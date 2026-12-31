const { createWaveHeader } = require('../audio-export');
module.exports = () => Buffer.concat([
  createWaveHeader(Buffer.from('01000100803e0000007d000002001000', 'hex'), 20), Buffer.alloc(20)
]);
