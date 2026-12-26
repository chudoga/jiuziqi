const SessionState = {
  snapshot() {
    return { mode, campaign, puzzle, aiSide, aiMask, activeStep, mainLineSave, branchOriginStep,
      researchMode: { ...researchMode }, gamePageActive, editorWindowOpen };
  },
  commit(patch = {}) {
    for (const key of ['mode','campaign','puzzle','aiSide','aiMask','activeStep','mainLineSave','branchOriginStep','researchMode','gamePageActive','editorWindowOpen']) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        if (key === 'researchMode') researchMode = { ...patch[key] };
        else if (key === 'gamePageActive' || key === 'editorWindowOpen' || key === 'campaign') {
          if (key === 'campaign') campaign = !!patch[key];
          else if (key === 'gamePageActive') gamePageActive = !!patch[key];
          else editorWindowOpen = !!patch[key];
        } else if (key === 'mode') mode = patch[key];
        else if (key === 'puzzle') puzzle = patch[key];
        else if (key === 'aiSide') aiSide = patch[key];
        else if (key === 'aiMask') aiMask = patch[key];
        else if (key === 'activeStep') activeStep = patch[key];
        else if (key === 'mainLineSave') mainLineSave = patch[key];
        else if (key === 'branchOriginStep') branchOriginStep = patch[key];
      }
    }
    store.set('mode', mode); store.set('campaign', campaign);
    return this.snapshot();
  }
};
