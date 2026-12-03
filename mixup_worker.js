/* Web Worker: solves a Mixup position off the UI thread. Message in: {pieces}; out: {ok, result|error}. */
importScripts('kociemba.js', 'mixup_model.js', 'mixup_solver.js');

self.onmessage = (e) => {
  try {
    const model = self.MixupModel.fromPieces(e.data.pieces);
    const result = model.isSolved() ? { stages: [], moves: [] } : self.MixupSolver.fullSolve(model);
    self.postMessage({ ok: true, result });
  } catch (err) {
    self.postMessage({ ok: false, error: (err && err.message) || String(err) });
  }
};
