// Windows x64, .NET Framework 4.8. sherpa-onnx C API v2.0.4.
// No command-line content, files of spoken text, or network transport.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;

internal static class CozyAlign {
    const string Lib = "sherpa-onnx-c-api.dll";
    const int MaxTokens = 512;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);

    [StructLayout(LayoutKind.Sequential)]
    struct Config {
        public IntPtr ModelDir, Lexicon;
        public float Beam, RetryBeam, TransitionScale, SelfLoopScale, AcousticScale;
        public int Debug;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Result {
        public float Duration;
        public IntPtr TextGrid;
        public int Count;
        public IntPtr Tiers;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Tier {
        public IntPtr Name;
        public int Count;
        public IntPtr Intervals;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Interval {
        public float Start, End;
        public IntPtr Text;
    }
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern IntPtr SherpaOnnxCreateForcedAligner(ref Config config);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern void SherpaOnnxDestroyForcedAligner(IntPtr model);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern IntPtr SherpaOnnxForcedAlignerCreateStream(IntPtr model);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern void SherpaOnnxDestroyOfflineStream(IntPtr stream);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern void SherpaOnnxAcceptWaveformOffline(IntPtr stream, int rate, float[] samples, int length);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern void SherpaOnnxOfflineStreamSetOption(IntPtr stream, string key, string value);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern IntPtr SherpaOnnxForcedAlignerCompute(IntPtr model, IntPtr stream, byte[] text);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)]
    static extern void SherpaOnnxDestroyForcedAlignmentResult(IntPtr result);

    static T Read<T>(IntPtr p, int i) {
        return (T)Marshal.PtrToStructure(IntPtr.Add(p, i*Marshal.SizeOf(typeof(T))),typeof(T));
    }
    static string Label(IntPtr p) {
        if (p == IntPtr.Zero) return "";
        int n=0;
        while (n<256 && Marshal.ReadByte(p,n)!=0) n++;
        var bytes=new byte[n];
        Marshal.Copy(p,bytes,0,n);
        return Utf8.GetString(bytes);
    }

    // Only one language model is resident. All model paths are constants,
    // relative to the installed application, never supplied by a request.
    static IntPtr model;
    static int language;
    static bool Load(int lang) {
        if (model!=IntPtr.Zero && language==lang) return true;
        if (model!=IntPtr.Zero) SherpaOnnxDestroyForcedAligner(model);
        model=IntPtr.Zero;
        string dir=lang==1 ? "en" : "zh";
        var config=new Config {
            ModelDir=Marshal.StringToHGlobalAnsi(dir),
            Lexicon=Marshal.StringToHGlobalAnsi(dir+"/lexicon.txt"),
            Beam=10, RetryBeam=0, TransitionScale=1, SelfLoopScale=0.1f, AcousticScale=0.1f
        };
        try {
            model=SherpaOnnxCreateForcedAligner(ref config);
            language=lang;
            return model!=IntPtr.Zero;
        } finally {
            Marshal.FreeHGlobal(config.ModelDir);
            Marshal.FreeHGlobal(config.Lexicon);
        }
    }

    static float[] Mono(byte[] pcm, int channels) {
        var output=new float[pcm.Length/(channels*2)];
        for (int i=0,k=0; i<output.Length; i++) {
            int s=BitConverter.ToInt16(pcm,k);
            k+=2;
            if (channels==2) { s+=BitConverter.ToInt16(pcm,k); k+=2; }
            output[i]=s/(32768f*channels);
        }
        return output;
    }
    static double Energy(float[] signal, int lo, int hi) {
        lo=Math.Max(0,lo); hi=Math.Min(signal.Length,hi);
        double sum=0;
        for (int i=lo; i<hi; i++) sum+=signal[i]*signal[i];
        return hi>lo ? sum/(hi-lo) : 0;
    }
    static int[] Validate(IntPtr result, float[] signal, int rate, string[] tokens, double energy) {
        if (result==IntPtr.Zero) return null;
        var data=Read<Result>(result,0);
        if (data.Count<2 || data.Tiers==IntPtr.Zero) return null;
        var tier=Read<Tier>(data.Tiers,1);
        if (tier.Count<=0 || tier.Count>2048 || tier.Intervals==IntPtr.Zero) return null;
        int[] times=new int[2*tokens.Length];
        int count=0, weak=0, previous=0, total=0;
        int duration=(int)Math.Round(signal.Length*1000.0/rate);
        for (int i=0; i<tier.Count; i++) {
            var interval=Read<Interval>(tier.Intervals,i);
            string label=Label(interval.Text);
            if (label.Length==0) continue;
            if (count>=tokens.Length || label!=tokens[count]) return null;
            int start=(int)Math.Round(interval.Start*1000), end=(int)Math.Round(interval.End*1000);
            if (start<previous || start-previous>2000 || start>=duration || end>duration+20) return null;
            end=Math.Min(end,duration);
            if (end-start<20 || end-start>(language==1 ? 1800 : 1200)) return null;
            if (Energy(signal,(int)(interval.Start*rate),(int)(interval.End*rate)) < energy*0.002) weak++;
            times[2*count]=start;
            times[2*count+1]=end;
            count++; previous=end; total+=end-start;
        }
        if (count!=tokens.Length || duration-previous>2000 || weak*10>count || total<duration*0.40) return null;
        // A forced path alone is not evidence that all speech is covered.
        // Reject prominent speech before/after the path or inside a long gap.
        int last=0, step=rate/50, margin=rate/10;
        for (int i=0; i<=count; i++) {
            int until=i<count ? (int)((long)times[2*i]*rate/1000)-margin : signal.Length;
            int voiced=0;
            for (int k=last; k+step<=until; k+=step) {
                if (Energy(signal,k,k+step)>energy*0.10 && ++voiced>=6) return null;
            }
            if (i<count) last=(int)((long)times[2*i+1]*rate/1000)+margin;
        }
        return times;
    }
    static int[] Align(string text,int lang,int rate,int channels,byte[] pcm) {
        if (lang==1 ? !Regex.IsMatch(text,@"\A[a-z]+(?:'[a-z]+)*(?: [a-z]+(?:'[a-z]+)*)*\z")
                    : !Regex.IsMatch(text,@"\A[\u3400-\u9fff]+\z")) return null;
        string[] words=lang==1 ? text.Split(' ') : Array.ConvertAll(text.ToCharArray(),c=>c.ToString());
        if (words.Length<2 || words.Length>MaxTokens) return null;
        float[] signal=Mono(pcm,channels);
        try {
            double energy=Energy(signal,0,signal.Length);
            if (energy<1e-7 || !Load(lang)) return null;
            var stream=SherpaOnnxForcedAlignerCreateStream(model);
            if (stream==IntPtr.Zero) return null;
            try {
                SherpaOnnxOfflineStreamSetOption(stream,"retry_beam","0");
                SherpaOnnxAcceptWaveformOffline(stream,rate,signal,signal.Length);
                var result=SherpaOnnxForcedAlignerCompute(model,stream,Utf8.GetBytes(text+"\0"));
                try { return Validate(result,signal,rate,words,energy); }
                finally { if (result!=IntPtr.Zero) SherpaOnnxDestroyForcedAlignmentResult(result); }
            } finally { SherpaOnnxDestroyOfflineStream(stream); }
        } finally { Array.Clear(signal,0,signal.Length); }
    }
    static bool Next(BinaryReader input,BinaryWriter output) {
        if (input.ReadUInt32()!=0x31414343) return false;
        int id=input.ReadInt32(), lang=input.ReadInt32(), rate=input.ReadInt32(), channels=input.ReadInt32();
        int n=input.ReadInt32(), size=input.ReadInt32();
        if (id<1 || (lang!=1 && lang!=2) || rate<8000 || rate>48000 || channels<1 || channels>2 ||
            n<1 || n>4096 || size<2 || size>8388608 || size>rate*channels*2*90 || size%(2*channels)!=0) return false;
        var chars=input.ReadBytes(n);
        var pcm=input.ReadBytes(size);
        if (chars.Length!=n || pcm.Length!=size) return false;
        int[] times=null;
        try { times=Align(Utf8.GetString(chars),lang,rate,channels,pcm); }
        finally { Array.Clear(chars,0,n);Array.Clear(pcm,0,size); }
        output.Write(id);
        output.Write(times==null ? 0 : times.Length/2);
        if (times!=null) foreach(int time in times) output.Write(time);
        output.Flush();
        return true;
    }
    static int Main(string[] args) {
        if (args.Length!=1 || args[0]!="--stdio-v1" || !Console.IsInputRedirected || !Console.IsOutputRedirected) return 2;
        try {
            Directory.SetCurrentDirectory(AppDomain.CurrentDomain.BaseDirectory);
            using(var input=new BinaryReader(Console.OpenStandardInput()))
            using(var output=new BinaryWriter(Console.OpenStandardOutput()))
                while(Next(input,output)) {}
            return 0;
        } catch(EndOfStreamException) { return 0; }
          catch(Exception) { return 1; }
        finally { if (model!=IntPtr.Zero) SherpaOnnxDestroyForcedAligner(model); }
    }
}
