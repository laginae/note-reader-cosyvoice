# PDF reading checks for 2.4

These are synthetic reading cases, not user documents or a claim of universal layout support. Use the public fixtures in the PDF tests. Check the spoken order and the source position together. When an exact selection is not available, fail closed or use only the explicitly selected text; never substitute full-file playback.

| Example | Listen for | Location or safe fallback |
| --- | --- | --- |
| Two columns across pages | Finish the left column before the right, then advance a page. | First source line in each column, never a bounding box across both. |
| Headings at body size | Numbered headings remain in order. | Use the correct page; do not invent coordinates. |
| Same sentence twice | Both occurrences survive in full reading. | An ambiguous selection without coordinates must not pick the first match. |
| Abstract and narrow keyword rail | Keep the abstract together. | Do not interleave lines from the rail. |
| Multi-row equation with separate tag | Smart mode omits the group, preserving nearby prose. | No highlight on a detached label. |
| Greek variable and subscript | Keep the variable name, never a broken Unicode half. | Fall back to the source line if pronunciation differs. |
| Numeric citation | Keep the citation according to the reading profile. | Do not turn a citation into a mathematical interval. |
| Vector graphic with caption | Skip confirmed internal labels, retain the caption. | Uncertain art stays unclassified. |
| Ruled table | Follow the repeat-headers preference and table mode. | Preserve the caption, do not guess missing structure. |
| Table continued on the next page | Treat confirmed pages independently; no invented merged rows. | A partial selection never imports adjacent cells or the other page. |
| Footnote and body | Honor the chosen footnote mode. | Preview and playback must agree on scope. |
| Scan without a text layer | Offer manual OCR, never auto-run or send the image. | A blank page must not silently select another page. |

Run the repository test suite. To check UI behavior, preview a page, select a single sentence, preview just that sentence, then close the preview while another document is playing. The existing player must retain its session and no new synthesis should be sent. Repeat with a blank selection, a changed file, a zoomed page and a rebuilt viewer.
