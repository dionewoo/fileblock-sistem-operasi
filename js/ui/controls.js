(function () {
  'use strict';

  window.FileBlock = window.FileBlock || {};
  window.FileBlock.ui = window.FileBlock.ui || {};

  class SimulationController {
    constructor() {
      this.method = 'contiguous';
      this.freeSpaceMode = 'bitmap';
      this.dirMode = 'single';
      this.activePage = 'home';
      this.playbackSpeed = 1200;
      this.isPlaying = false;
      this.playInterval = null;

      this.currentInput = {
        diskSize: 12,
        blockKB: 4,
        accessN: 4,
        ops: [
          { type: 'create', name: 'A', sizeKB: 10 },
          { type: 'create', name: 'B', sizeKB: 6 },
          { type: 'create', name: 'C', sizeKB: 15 },
          { type: 'delete', name: 'B' },
          { type: 'create', name: 'D', sizeKB: 13 }
        ]
      };

      this.simulationResult = null;
      this.comparisonResults = null;
      this.currentStepIndex = 0;
    }

    init() {
      this.bindEvents();
      this.bindRouting();
      this.updateCustomBlocksVisibility();
      this.runSimulation();
      this.goToStep(0);
      this.handleRouting();

      setTimeout(() => {
        if (window.FileBlock.ui.charts) {
          window.FileBlock.ui.charts.init();
          this.refreshAll();
          if (this.activePage === 'komparasi') {
            window.FileBlock.ui.charts.resize();
          }
        }
      }, 150);
    }

    bindRouting() {
      window.addEventListener('hashchange', () => {
        window.scrollTo(0, 0);
        this.handleRouting();
      });
    }

    handleRouting() {
      const rawHash = (location.hash || '#home').slice(1).toLowerCase();
      const validPages = ['home', 'alokasi', 'freespace', 'direktori', 'komparasi'];
      this.activePage = validPages.includes(rawHash) ? rawHash : 'home';

      validPages.forEach(pg => {
        const viewEl = document.getElementById(`view-${pg}`);
        if (viewEl) {
          viewEl.classList.toggle('hidden', pg !== this.activePage);
        }
      });

      document.querySelectorAll('.nav-link').forEach(link => {
        const pageAttr = link.getAttribute('data-page');
        const href = (link.getAttribute('href') || '').replace('#', '');
        const isActive = (pageAttr === this.activePage || href === this.activePage);
        link.classList.toggle('active', isActive);
        link.classList.toggle('on', isActive);
      });

      const pageTitles = {
        home: 'FileBlock - Simulator Alokasi File System',
        alokasi: 'Alokasi File - FileBlock',
        freespace: 'Free Space - FileBlock',
        direktori: 'Struktur Direktori - FileBlock',
        komparasi: 'Komparasi - FileBlock'
      };
      document.title = pageTitles[this.activePage] || 'FileBlock';

      if (this.activePage === 'komparasi') {
        setTimeout(() => {
          if (window.FileBlock.ui.charts && typeof window.FileBlock.ui.charts.resize === 'function') {
            window.FileBlock.ui.charts.resize();
          }
        }, 50);
      }
    }

    bindEvents() {
      document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', () => {
          const href = link.getAttribute('href');
          const page = link.getAttribute('data-page') || (href ? href.replace('#', '') : null);
          if (page) {
            location.hash = `#${page}`;
          }
        });
      });

      document.querySelectorAll('.method-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.method = btn.getAttribute('data-method') || 'contiguous';
          this.updateMethodTabs();
          this.updateCustomBlocksVisibility();
          this.runSimulation();
        });
      });

      document.querySelectorAll('.freespace-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.freeSpaceMode = btn.getAttribute('data-mode') || 'bitmap';
          this.renderFreeSpace();
        });
      });

      document.querySelectorAll('.dir-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.dirMode = btn.getAttribute('data-mode') || 'single';
          this.renderDirectory();
        });
      });

      const btnPrev = document.getElementById('btn-prev');
      const btnNext = document.getElementById('btn-next');
      const btnPlay = document.getElementById('btn-play');

      if (btnPrev) btnPrev.addEventListener('click', () => this.prevStep());
      if (btnNext) btnNext.addEventListener('click', () => this.nextStep());
      if (btnPlay) btnPlay.addEventListener('click', () => this.togglePlay());

      const speedSlider = document.getElementById('playback-speed-slider');
      if (speedSlider) {
        speedSlider.addEventListener('input', (e) => {
          this.playbackSpeed = Number(e.target.value);
          const lbl = document.getElementById('playback-speed-label');
          if (lbl) lbl.textContent = `${(this.playbackSpeed / 1000).toFixed(1)}s`;
          if (this.isPlaying) {
            this.pause();
            this.play();
          }
        });
      }

      const btnAdd = document.getElementById('btn-add-file');
      if (btnAdd) {
        btnAdd.addEventListener('click', (e) => {
          e.preventDefault();
          this.handleAddFile();
        });
      }

      const addForm = document.getElementById('form-add-file');
      if (addForm) {
        addForm.addEventListener('submit', (e) => {
          e.preventDefault();
          this.handleAddFile();
        });
      }

      const btnRand = document.getElementById('btn-randomize-blocks');
      if (btnRand) {
        btnRand.addEventListener('click', () => {
          const step = this.getCurrentStep();
          if (!step) return;
          const freeBlocks = step.blocks.filter(b => b.status === 'free' || b.status === 'hole').map(b => b.index);
          const sizeInp = document.getElementById('input-file-size');
          const sizeKB = sizeInp ? Math.max(1, Number(sizeInp.value) || 4) : 4;
          const needed = Math.ceil(sizeKB / this.currentInput.blockKB);
          if (freeBlocks.length < needed) return;
          const shuffled = [...freeBlocks].sort(() => Math.random() - 0.5);
          const chosen = shuffled.slice(0, needed).sort((a, b) => a - b);
          const customInp = document.getElementById('input-custom-blocks');
          if (customInp) customInp.value = chosen.join(', ');
        });
      }

      const btnClear = document.getElementById('btn-clear-disk');
      if (btnClear) {
        btnClear.addEventListener('click', (e) => {
          e.preventDefault();
          this.currentInput.ops = [];
          this.currentStepIndex = 0;
          this.runSimulation();
          this.goToStep(0);
          const nameInp = document.getElementById('input-file-name');
          if (nameInp) nameInp.value = 'A';
          const sizeInp = document.getElementById('input-file-size');
          if (sizeInp) sizeInp.value = '10';
          const customInp = document.getElementById('input-custom-blocks');
          if (customInp) customInp.value = '';
        });
      }
    }

    runSimulation() {
      this.simulationResult = window.FileBlock.run(this.currentInput, this.method);
      this.comparisonResults = window.FileBlock.core.runner.runAllMethods(this.currentInput);

      if (this.currentStepIndex >= this.simulationResult.steps.length) {
        this.currentStepIndex = Math.max(0, this.simulationResult.steps.length - 1);
      }

      this.refreshAll();
    }

    getCurrentStep() {
      if (!this.simulationResult || !this.simulationResult.steps || this.simulationResult.steps.length === 0) {
        return null;
      }
      const idx = Math.max(0, Math.min(this.simulationResult.steps.length - 1, this.currentStepIndex));
      return this.simulationResult.steps[idx];
    }

    refreshAll() {
      const step = this.getCurrentStep();
      if (!step) return;

      const totalSteps = this.simulationResult.steps.length;

      window.FileBlock.ui.diskView.renderDiskGrid(step.blocks, this.method);
      window.FileBlock.ui.diskView.renderStepLog(step, this.currentStepIndex, totalSteps);
      window.FileBlock.ui.diskView.renderActiveFiles(step.activeFiles, (fileId) => this.handleDeleteFile(fileId));
      window.FileBlock.ui.diskView.renderFatTable(step.fat, step.activeFiles);
      window.FileBlock.ui.diskView.renderInodeCards(step.inodes);

      this.renderFreeSpace();
      this.renderDirectory();

      if (window.FileBlock.ui.charts && this.comparisonResults) {
        const stepIdx = this.currentStepIndex;
        const cSteps = (this.comparisonResults.contiguous && this.comparisonResults.contiguous.steps) || [];
        const lSteps = (this.comparisonResults.linked && this.comparisonResults.linked.steps) || [];
        const iSteps = (this.comparisonResults.indexed && this.comparisonResults.indexed.steps) || [];

        const cStep = cSteps[Math.min(stepIdx, Math.max(0, cSteps.length - 1))] || step;
        const lStep = lSteps[Math.min(stepIdx, Math.max(0, lSteps.length - 1))] || step;
        const iStep = iSteps[Math.min(stepIdx, Math.max(0, iSteps.length - 1))] || step;

        const liveComparison = {
          contiguous: cStep,
          linked: lStep,
          indexed: iStep
        };

        window.FileBlock.ui.charts.updateCharts(liveComparison);
        window.FileBlock.ui.charts.renderComparisonTable(liveComparison);
      }
    }

    renderFreeSpace() {
      const step = this.getCurrentStep();
      if (!step) return;
      window.FileBlock.ui.diskView.renderFreeSpaceModule(step.freeSpaceState, this.currentInput.blockKB, this.freeSpaceMode);
    }

    renderDirectory() {
      const step = this.getCurrentStep();
      if (!step) return;
      const dirData = window.FileBlock.modules.directory.buildDirectory(this.dirMode, step.activeFiles);
      window.FileBlock.ui.diskView.renderDirectoryModule(dirData, this.dirMode);
    }

    updateMethodTabs() {
      document.querySelectorAll('.method-tab-btn').forEach(btn => {
        const m = btn.getAttribute('data-method');
        const isActive = (m === this.method);
        btn.classList.toggle('active', isActive);
        btn.classList.toggle('on', isActive);
      });
      this.updateCustomBlocksVisibility();
    }

    updateCustomBlocksVisibility() {
      const wrapper = document.getElementById('linked-custom-blocks-wrapper');
      if (wrapper) {
        wrapper.classList.toggle('hidden', this.method === 'contiguous');
      }
    }

    prevStep() {
      if (this.currentStepIndex > 0) {
        this.goToStep(this.currentStepIndex - 1);
      }
    }

    nextStep() {
      if (this.simulationResult && this.currentStepIndex < this.simulationResult.steps.length - 1) {
        this.goToStep(this.currentStepIndex + 1);
      } else if (this.isPlaying) {
        this.pause();
      }
    }

    goToStep(index) {
      if (!this.simulationResult || !this.simulationResult.steps) return;
      this.currentStepIndex = Math.max(0, Math.min(this.simulationResult.steps.length - 1, index));
      this.refreshAll();
    }

    togglePlay() {
      if (this.isPlaying) {
        this.pause();
      } else {
        this.play();
      }
    }

    play() {
      if (!this.simulationResult || !this.simulationResult.steps || this.simulationResult.steps.length <= 1) return;
      if (this.currentStepIndex >= this.simulationResult.steps.length - 1) {
        this.currentStepIndex = 0;
      }
      this.isPlaying = true;
      this.updatePlayBtn();

      this.playInterval = setInterval(() => {
        if (this.currentStepIndex < this.simulationResult.steps.length - 1) {
          this.nextStep();
        } else {
          this.pause();
        }
      }, this.playbackSpeed);
    }

    pause() {
      this.isPlaying = false;
      if (this.playInterval) {
        clearInterval(this.playInterval);
        this.playInterval = null;
      }
      this.updatePlayBtn();
    }

    updatePlayBtn() {
      const btn = document.getElementById('btn-play');
      if (!btn) return;
      btn.textContent = this.isPlaying ? 'Pause' : 'Play';
    }

    handleAddFile() {
      const nameInp = document.getElementById('input-file-name');
      const sizeInp = document.getElementById('input-file-size');
      const customInp = document.getElementById('input-custom-blocks');

      let name = nameInp ? nameInp.value.trim() : '';
      const sizeKB = sizeInp ? Math.max(1, Number(sizeInp.value) || 4) : 4;

      if (!name) {
        const existingNames = this.currentInput.ops.filter(o => o.type === 'create').map(o => o.name);
        for (let code = 65; code <= 90; code++) {
          const letter = String.fromCharCode(code);
          if (!existingNames.includes(letter)) {
            name = letter;
            break;
          }
        }
        if (!name) name = `File${this.currentInput.ops.length + 1}`;
      }

      let customBlocks = null;
      if (this.method !== 'contiguous' && customInp && customInp.value.trim()) {
        const parts = customInp.value.split(/[,;\s]+/).map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
        if (parts.length > 0) {
          customBlocks = parts;
        }
      }

      const op = {
        type: 'create',
        name,
        sizeKB
      };
      if (customBlocks) {
        op.customBlocks = customBlocks;
      }

      this.currentInput.ops.push(op);
      this.runSimulation();
      this.goToStep(this.simulationResult.steps.length - 1);

      if (customInp) {
        customInp.value = '';
      }

      if (nameInp) {
        const existingNames = this.currentInput.ops.filter(o => o.type === 'create').map(o => o.name);
        let nextName = '';
        for (let code = 65; code <= 90; code++) {
          const letter = String.fromCharCode(code);
          if (!existingNames.includes(letter)) {
            nextName = letter;
            break;
          }
        }
        nameInp.value = nextName || `File${this.currentInput.ops.length + 1}`;
      }
    }

    handleDeleteFile(fileId) {
      const step = this.getCurrentStep();
      if (!step || !step.activeFiles || !step.activeFiles[fileId]) return;

      const f = step.activeFiles[fileId];
      this.currentInput.ops.push({
        type: 'delete',
        name: f.name || fileId,
        file: fileId
      });

      this.runSimulation();
      this.goToStep(this.simulationResult.steps.length - 1);
    }
  }

  window.FileBlock.ui.controls = new SimulationController();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      window.FileBlock.ui.controls.init();
    });
  } else {
    window.FileBlock.ui.controls.init();
  }
})();