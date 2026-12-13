import { computeAutoWindowLevel, computeSliceZSpacing } from './adapter.mjs';
export class RadiomicsMprViewer {
    sagCanvas;
    axCanvas;
    corCanvas;
    sagOffscreen;
    axOffscreen;
    corOffscreen;
    slices = [];
    pixelSlices = [];
    selected = -1;
    wc = 40;
    ww = 400;
    sagColIndex = 0;
    corRowIndex = 0;
    mipEnabled = false;
    mipThicknessMm = 15;
    sagCam = {
        zoom: 1,
        panX: 0,
        panY: 0
    };
    axCam = {
        zoom: 1,
        panX: 0,
        panY: 0
    };
    corCam = {
        zoom: 1,
        panX: 0,
        panY: 0
    };
    sagDirty = true;
    axDirty = true;
    corDirty = true;
    roiMasks = new Map();
    undoStack = [];
    maxUndo = 20;
    previewPane = null;
    previewEllipse = null;
    previewPolygon = [];
    showMask = true;
    constructor(sagCanvas, axCanvas, corCanvas){
        this.sagCanvas = sagCanvas;
        this.axCanvas = axCanvas;
        this.corCanvas = corCanvas;
        this.sagOffscreen = document.createElement('canvas');
        this.axOffscreen = document.createElement('canvas');
        this.corOffscreen = document.createElement('canvas');
    }
    setSeries(slices, pixelSlices) {
        this.slices = slices;
        this.pixelSlices = pixelSlices;
        this.selected = Math.floor(slices.length / 2);
        this.sagColIndex = slices.length ? Math.floor(slices[0].columns / 2) : 0;
        this.corRowIndex = slices.length ? Math.floor(slices[0].rows / 2) : 0;
        this.mipEnabled = false;
        const autoWL = computeAutoWindowLevel(slices, pixelSlices);
        this.wc = autoWL.wc;
        this.ww = Math.max(1, autoWL.ww);
        this.roiMasks.clear();
        this.undoStack = [];
        this.clearPreview();
        this.resetCameras();
        this.sagDirty = true;
        this.axDirty = true;
        this.corDirty = true;
        this.renderAll();
    }
    hasSeries() {
        return this.slices.length > 0;
    }
    isMultiSlice() {
        return this.slices.length >= 2;
    }
    getSlices() {
        return this.slices;
    }
    getPixelSlices() {
        return this.pixelSlices;
    }
    getSelectedIndex() {
        return this.selected;
    }
    getSagittalColumn() {
        return this.sagColIndex;
    }
    getCoronalRow() {
        return this.corRowIndex;
    }
    getSagittalOffsetMm() {
        if (!this.slices.length) return 0;
        const s0 = this.slices[0];
        return (this.sagColIndex - s0.columns / 2) * s0.spacing[1];
    }
    getCoronalOffsetMm() {
        if (!this.slices.length) return 0;
        const s0 = this.slices[0];
        return (this.corRowIndex - s0.rows / 2) * s0.spacing[0];
    }
    setSagittalOffsetMm(mm) {
        if (!this.slices.length) return;
        const s0 = this.slices[0];
        this.sagColIndex = Math.max(0, Math.min(s0.columns - 1, Math.round(s0.columns / 2 + mm / s0.spacing[1])));
        this.sagDirty = true;
        this.renderAll();
    }
    setCoronalOffsetMm(mm) {
        if (!this.slices.length) return;
        const s0 = this.slices[0];
        this.corRowIndex = Math.max(0, Math.min(s0.rows - 1, Math.round(s0.rows / 2 + mm / s0.spacing[0])));
        this.corDirty = true;
        this.renderAll();
    }
    setSagittalColumn(col) {
        if (!this.slices.length) return;
        this.sagColIndex = Math.max(0, Math.min(this.slices[0].columns - 1, Math.round(col)));
        this.sagDirty = true;
        this.renderAll();
    }
    setCoronalRow(row) {
        if (!this.slices.length) return;
        this.corRowIndex = Math.max(0, Math.min(this.slices[0].rows - 1, Math.round(row)));
        this.corDirty = true;
        this.renderAll();
    }
    setSelectedIndex(idx) {
        if (!this.slices.length) return;
        this.selected = Math.max(0, Math.min(this.slices.length - 1, Math.round(idx)));
        this.axDirty = true;
        this.renderAll();
    }
    setWindowLevel(center, width) {
        this.wc = Math.round(center);
        this.ww = Math.max(1, Math.round(width));
        this.sagDirty = true;
        this.axDirty = true;
        this.corDirty = true;
        this.renderAll();
    }
    adjustWindowLevel(deltaWidth, deltaCenter) {
        this.ww = Math.max(2, Math.round(this.ww + deltaWidth));
        this.wc = Math.round(this.wc + deltaCenter);
        this.sagDirty = true;
        this.axDirty = true;
        this.corDirty = true;
        this.renderAll();
    }
    autoWindowLevel() {
        if (!this.slices.length) return;
        const { wc, ww } = computeAutoWindowLevel(this.slices, this.pixelSlices);
        this.setWindowLevel(wc, ww);
    }
    getWindowLevel() {
        return {
            wc: this.wc,
            ww: this.ww
        };
    }
    setMip(enabled) {
        this.mipEnabled = enabled;
        this.sagDirty = true;
        this.corDirty = true;
        this.renderSagittal();
        this.renderCoronal();
    }
    setShowMask(show) {
        this.showMask = show;
        this.renderAll();
    }
    resetCameras() {
        this.sagCam = {
            zoom: 1,
            panX: 0,
            panY: 0
        };
        this.axCam = {
            zoom: 1,
            panX: 0,
            panY: 0
        };
        this.corCam = {
            zoom: 1,
            panX: 0,
            panY: 0
        };
        this.renderAll();
    }
    getCam(pane) {
        return pane === 'sag' ? this.sagCam : pane === 'cor' ? this.corCam : this.axCam;
    }
    panPane(pane, dx, dy) {
        const cam = this.getCam(pane);
        cam.panX += dx;
        cam.panY += dy;
        if (pane === 'sag') this.renderSagittal();
        else if (pane === 'cor') this.renderCoronal();
        else this.renderAxial();
    }
    zoomPane(pane, factor) {
        const cam = this.getCam(pane);
        cam.zoom = Math.max(0.5, Math.min(10, cam.zoom * factor));
        if (pane === 'sag') this.renderSagittal();
        else if (pane === 'cor') this.renderCoronal();
        else this.renderAxial();
    }
    getPhysicalZSpanMm() {
        const N = this.slices.length;
        const avgStep = computeSliceZSpacing(this.slices);
        if (N <= 1) return Math.max(1, avgStep);
        const span = Math.abs(this.slices[N - 1].scalar - this.slices[0].scalar);
        return Math.max(avgStep, span + avgStep);
    }
    getDrawRect(canvasW, canvasH, physW, physH, cam) {
        const baseScale = Math.min(canvasW / physW, canvasH / physH) * 0.96;
        const w = physW * baseScale * cam.zoom;
        const h = physH * baseScale * cam.zoom;
        const x = (canvasW - w) / 2 + cam.panX;
        const y = (canvasH - h) / 2 + cam.panY;
        return {
            x,
            y,
            w,
            h
        };
    }
    resizeCanvasToDisplay(canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        return {
            w,
            h
        };
    }
    getAxialDrawRect() {
        const s = this.slices[this.selected];
        const physW = s.columns * s.spacing[1];
        const physH = s.rows * s.spacing[0];
        return this.getDrawRect(this.axCanvas.width, this.axCanvas.height, physW, physH, this.axCam);
    }
    getSagittalDrawRect() {
        const s0 = this.slices[0];
        const rowMm = s0.rows * s0.spacing[0];
        const zSpanMm = this.getPhysicalZSpanMm();
        return this.getDrawRect(this.sagCanvas.width, this.sagCanvas.height, rowMm, zSpanMm, this.sagCam);
    }
    getCoronalDrawRect() {
        const s0 = this.slices[0];
        const colMm = s0.columns * s0.spacing[1];
        const zSpanMm = this.getPhysicalZSpanMm();
        return this.getDrawRect(this.corCanvas.width, this.corCanvas.height, colMm, zSpanMm, this.corCam);
    }
    clientToAxialPixel(clientX, clientY) {
        if (!this.slices.length || this.selected < 0) return null;
        const s = this.slices[this.selected];
        const domRect = this.axCanvas.getBoundingClientRect();
        const dpr = this.axCanvas.width / Math.max(1, domRect.width);
        const cx = (clientX - domRect.left) * dpr;
        const cy = (clientY - domRect.top) * dpr;
        const rect = this.getAxialDrawRect();
        const relX = (cx - rect.x) / Math.max(1, rect.w);
        const relY = (cy - rect.y) / Math.max(1, rect.h);
        if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null;
        return {
            col: Math.max(0, Math.min(s.columns - 1, Math.floor(relX * s.columns))),
            row: Math.max(0, Math.min(s.rows - 1, Math.floor(relY * s.rows)))
        };
    }
    clientToSagittalCoord(clientX, clientY) {
        if (!this.isMultiSlice()) return null;
        const s0 = this.slices[0];
        const N = this.slices.length;
        const flipAP = s0.col[1] < 0;
        const domRect = this.sagCanvas.getBoundingClientRect();
        const dpr = this.sagCanvas.width / Math.max(1, domRect.width);
        const cx = (clientX - domRect.left) * dpr;
        const cy = (clientY - domRect.top) * dpr;
        const rect = this.getSagittalDrawRect();
        const relX = (cx - rect.x) / Math.max(1, rect.w);
        const relY = (cy - rect.y) / Math.max(1, rect.h);
        if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null;
        const sagX = Math.max(0, Math.min(s0.rows - 1, Math.floor(relX * s0.rows)));
        const sagY = Math.max(0, Math.min(N - 1, Math.floor(relY * N)));
        const row = flipAP ? s0.rows - 1 - sagX : sagX;
        const zIdx = N - 1 - sagY;
        return {
            row,
            zIdx,
            sagX,
            sagY
        };
    }
    clientToCoronalCoord(clientX, clientY) {
        if (!this.isMultiSlice()) return null;
        const s0 = this.slices[0];
        const N = this.slices.length;
        const domRect = this.corCanvas.getBoundingClientRect();
        const dpr = this.corCanvas.width / Math.max(1, domRect.width);
        const cx = (clientX - domRect.left) * dpr;
        const cy = (clientY - domRect.top) * dpr;
        const rect = this.getCoronalDrawRect();
        const relX = (cx - rect.x) / Math.max(1, rect.w);
        const relY = (cy - rect.y) / Math.max(1, rect.h);
        if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null;
        const corX = Math.max(0, Math.min(s0.columns - 1, Math.floor(relX * s0.columns)));
        const corY = Math.max(0, Math.min(N - 1, Math.floor(relY * N)));
        const zIdx = N - 1 - corY;
        return {
            col: corX,
            zIdx,
            corX,
            corY
        };
    }
    getValueAt(zIdx, row, col) {
        const arr = this.pixelSlices[zIdx];
        const s = this.slices[zIdx];
        if (!arr || !s) return null;
        if (row < 0 || row >= s.rows || col < 0 || col >= s.columns) return null;
        return arr[row * s.columns + col];
    }
    navigateFromAxial(clientX, clientY) {
        const pt = this.clientToAxialPixel(clientX, clientY);
        if (!pt) return false;
        this.sagColIndex = pt.col;
        this.corRowIndex = pt.row;
        this.sagDirty = true;
        this.corDirty = true;
        this.renderAll();
        return true;
    }
    navigateFromSagittal(clientX, clientY) {
        const pt = this.clientToSagittalCoord(clientX, clientY);
        if (!pt) return false;
        this.selected = pt.zIdx;
        this.corRowIndex = pt.row;
        this.axDirty = true;
        this.corDirty = true;
        this.renderAll();
        return true;
    }
    navigateFromCoronal(clientX, clientY) {
        const pt = this.clientToCoronalCoord(clientX, clientY);
        if (!pt) return false;
        this.selected = pt.zIdx;
        this.sagColIndex = pt.col;
        this.axDirty = true;
        this.sagDirty = true;
        this.renderAll();
        return true;
    }
    ensureMaskSlice(zIdx) {
        let m = this.roiMasks.get(zIdx);
        if (!m) {
            const s = this.slices[zIdx];
            m = new Uint8Array(s.rows * s.columns);
            this.roiMasks.set(zIdx, m);
        }
        return m;
    }
    pushUndo(touchedSlices) {
        const snap = new Map();
        for (const z of touchedSlices){
            const existing = this.roiMasks.get(z);
            snap.set(z, existing ? new Uint8Array(existing) : null);
        }
        this.undoStack.push(snap);
        if (this.undoStack.length > this.maxUndo) {
            this.undoStack.shift();
        }
    }
    undo() {
        const snap = this.undoStack.pop();
        if (!snap) return false;
        for (const [z, arr] of snap){
            if (arr) this.roiMasks.set(z, arr);
            else this.roiMasks.delete(z);
        }
        this.renderAll();
        return true;
    }
    canUndo() {
        return this.undoStack.length > 0;
    }
    clearActiveSliceRoi() {
        if (this.selected < 0 || !this.roiMasks.has(this.selected)) return;
        this.pushUndo([
            this.selected
        ]);
        this.roiMasks.delete(this.selected);
        this.renderAll();
    }
    clearAllRoi() {
        if (!this.roiMasks.size) return;
        this.pushUndo(Array.from(this.roiMasks.keys()));
        this.roiMasks.clear();
        this.renderAll();
    }
    paintAxialBrush(col, row, radiusPx, erase) {
        if (this.selected < 0) return;
        const s = this.slices[this.selected];
        const mask = this.ensureMaskSlice(this.selected);
        const val = erase ? 0 : 1;
        const r2 = radiusPx * radiusPx;
        const rMin = Math.max(0, Math.floor(row - radiusPx));
        const rMax = Math.min(s.rows - 1, Math.ceil(row + radiusPx));
        const cMin = Math.max(0, Math.floor(col - radiusPx));
        const cMax = Math.min(s.columns - 1, Math.ceil(col + radiusPx));
        for(let r = rMin; r <= rMax; r++){
            const dy = r - row;
            const base = r * s.columns;
            for(let c = cMin; c <= cMax; c++){
                const dx = c - col;
                if (dx * dx + dy * dy <= r2) {
                    mask[base + c] = val;
                }
            }
        }
        if (erase) this.pruneEmptySlice(this.selected);
        this.renderAll();
    }
    paintSagittalBrush(row, zIdx, radiusPx, erase) {
        if (!this.isMultiSlice()) return;
        const s0 = this.slices[0];
        const N = this.slices.length;
        const val = erase ? 0 : 1;
        const zStep = computeSliceZSpacing(this.slices);
        const physRadMm = Math.max(0.5, radiusPx * s0.spacing[0]);
        const rRad = Math.max(1, Math.round(physRadMm / s0.spacing[0]));
        const zRad = Math.max(0, Math.round(physRadMm / Math.max(0.2, zStep)));
        const rMin = Math.max(0, row - rRad);
        const rMax = Math.min(s0.rows - 1, row + rRad);
        const zMin = Math.max(0, zIdx - zRad);
        const zMax = Math.min(N - 1, zIdx + zRad);
        const col = this.sagColIndex;
        for(let z = zMin; z <= zMax; z++){
            const dzMm = (z - zIdx) * zStep;
            const mask = this.ensureMaskSlice(z);
            for(let r = rMin; r <= rMax; r++){
                const drMm = (r - row) * s0.spacing[0];
                if (drMm * drMm + dzMm * dzMm <= physRadMm * physRadMm) {
                    mask[r * s0.columns + col] = val;
                }
            }
            if (erase) this.pruneEmptySlice(z);
        }
        this.renderAll();
    }
    paintCoronalBrush(col, zIdx, radiusPx, erase) {
        if (!this.isMultiSlice()) return;
        const s0 = this.slices[0];
        const N = this.slices.length;
        const val = erase ? 0 : 1;
        const zStep = computeSliceZSpacing(this.slices);
        const physRadMm = Math.max(0.5, radiusPx * s0.spacing[1]);
        const cRad = Math.max(1, Math.round(physRadMm / s0.spacing[1]));
        const zRad = Math.max(0, Math.round(physRadMm / Math.max(0.2, zStep)));
        const cMin = Math.max(0, col - cRad);
        const cMax = Math.min(s0.columns - 1, col + cRad);
        const zMin = Math.max(0, zIdx - zRad);
        const zMax = Math.min(N - 1, zIdx + zRad);
        const row = this.corRowIndex;
        for(let z = zMin; z <= zMax; z++){
            const dzMm = (z - zIdx) * zStep;
            const mask = this.ensureMaskSlice(z);
            const base = row * s0.columns;
            for(let c = cMin; c <= cMax; c++){
                const dcMm = (c - col) * s0.spacing[1];
                if (dcMm * dcMm + dzMm * dzMm <= physRadMm * physRadMm) {
                    mask[base + c] = val;
                }
            }
            if (erase) this.pruneEmptySlice(z);
        }
        this.renderAll();
    }
    setEllipsePreview(pane, x0, y0, x1, y1) {
        this.previewPane = pane;
        this.previewEllipse = {
            x0,
            y0,
            x1,
            y1
        };
        this.renderAll();
    }
    commitEllipse(pane, x0, y0, x1, y1) {
        this.clearPreview();
        if (!this.slices.length) return;
        if (pane === 'ax' && this.selected >= 0) {
            const s = this.slices[this.selected];
            this.pushUndo([
                this.selected
            ]);
            const mask = this.ensureMaskSlice(this.selected);
            const cx = (x0 + x1) / 2;
            const cy = (y0 + y1) / 2;
            const rx = Math.max(1, Math.abs(x1 - x0) / 2);
            const ry = Math.max(1, Math.abs(y1 - y0) / 2);
            const rMin = Math.max(0, Math.floor(cy - ry));
            const rMax = Math.min(s.rows - 1, Math.ceil(cy + ry));
            const cMin = Math.max(0, Math.floor(cx - rx));
            const cMax = Math.min(s.columns - 1, Math.ceil(cx + rx));
            for(let r = rMin; r <= rMax; r++){
                const ny = (r - cy) / ry;
                const base = r * s.columns;
                for(let c = cMin; c <= cMax; c++){
                    const nx = (c - cx) / rx;
                    if (nx * nx + ny * ny <= 1.0) mask[base + c] = 1;
                }
            }
        } else if (pane === 'sag' && this.isMultiSlice()) {
            const s0 = this.slices[0];
            const N = this.slices.length;
            const flipAP = s0.col[1] < 0;
            const cx = (x0 + x1) / 2;
            const cy = (y0 + y1) / 2;
            const rx = Math.max(1, Math.abs(x1 - x0) / 2);
            const ry = Math.max(0.5, Math.abs(y1 - y0) / 2);
            const yMin = Math.max(0, Math.floor(cy - ry));
            const yMax = Math.min(N - 1, Math.ceil(cy + ry));
            const xMin = Math.max(0, Math.floor(cx - rx));
            const xMax = Math.min(s0.rows - 1, Math.ceil(cx + rx));
            const touched = [];
            for(let sy = yMin; sy <= yMax; sy++)touched.push(N - 1 - sy);
            this.pushUndo(touched);
            for(let sy = yMin; sy <= yMax; sy++){
                const zIdx = N - 1 - sy;
                const ny = (sy - cy) / ry;
                const mask = this.ensureMaskSlice(zIdx);
                for(let sx = xMin; sx <= xMax; sx++){
                    const nx = (sx - cx) / rx;
                    if (nx * nx + ny * ny <= 1.0) {
                        const row = flipAP ? s0.rows - 1 - sx : sx;
                        mask[row * s0.columns + this.sagColIndex] = 1;
                    }
                }
            }
        } else if (pane === 'cor' && this.isMultiSlice()) {
            const s0 = this.slices[0];
            const N = this.slices.length;
            const cx = (x0 + x1) / 2;
            const cy = (y0 + y1) / 2;
            const rx = Math.max(1, Math.abs(x1 - x0) / 2);
            const ry = Math.max(0.5, Math.abs(y1 - y0) / 2);
            const yMin = Math.max(0, Math.floor(cy - ry));
            const yMax = Math.min(N - 1, Math.ceil(cy + ry));
            const xMin = Math.max(0, Math.floor(cx - rx));
            const xMax = Math.min(s0.columns - 1, Math.ceil(cx + rx));
            const touched = [];
            for(let sy = yMin; sy <= yMax; sy++)touched.push(N - 1 - sy);
            this.pushUndo(touched);
            for(let sy = yMin; sy <= yMax; sy++){
                const zIdx = N - 1 - sy;
                const ny = (sy - cy) / ry;
                const mask = this.ensureMaskSlice(zIdx);
                const base = this.corRowIndex * s0.columns;
                for(let sx = xMin; sx <= xMax; sx++){
                    const nx = (sx - cx) / rx;
                    if (nx * nx + ny * ny <= 1.0) mask[base + sx] = 1;
                }
            }
        }
        this.renderAll();
    }
    setFreehandPreview(pane, pts) {
        this.previewPane = pane;
        this.previewPolygon = pts;
        this.renderAll();
    }
    commitFreehand(pane, pts) {
        this.clearPreview();
        if (pts.length < 3 || !this.slices.length) return;
        if (pane === 'ax' && this.selected >= 0) {
            const s = this.slices[this.selected];
            this.pushUndo([
                this.selected
            ]);
            const mask = this.ensureMaskSlice(this.selected);
            rasterizePolygon(pts, s.columns, s.rows, (c, r)=>{
                mask[r * s.columns + c] = 1;
            });
        } else if (pane === 'sag' && this.isMultiSlice()) {
            const s0 = this.slices[0];
            const N = this.slices.length;
            const flipAP = s0.col[1] < 0;
            const minY = Math.max(0, Math.floor(Math.min(...pts.map((p)=>p.y))));
            const maxY = Math.min(N - 1, Math.ceil(Math.max(...pts.map((p)=>p.y))));
            const touched = [];
            for(let sy = minY; sy <= maxY; sy++)touched.push(N - 1 - sy);
            this.pushUndo(touched);
            rasterizePolygon(pts, s0.rows, N, (sx, sy)=>{
                const zIdx = N - 1 - sy;
                const row = flipAP ? s0.rows - 1 - sx : sx;
                const mask = this.ensureMaskSlice(zIdx);
                mask[row * s0.columns + this.sagColIndex] = 1;
            });
        } else if (pane === 'cor' && this.isMultiSlice()) {
            const s0 = this.slices[0];
            const N = this.slices.length;
            const minY = Math.max(0, Math.floor(Math.min(...pts.map((p)=>p.y))));
            const maxY = Math.min(N - 1, Math.ceil(Math.max(...pts.map((p)=>p.y))));
            const touched = [];
            for(let sy = minY; sy <= maxY; sy++)touched.push(N - 1 - sy);
            this.pushUndo(touched);
            rasterizePolygon(pts, s0.columns, N, (sx, sy)=>{
                const zIdx = N - 1 - sy;
                const mask = this.ensureMaskSlice(zIdx);
                mask[this.corRowIndex * s0.columns + sx] = 1;
            });
        }
        this.renderAll();
    }
    regionGrowAxial(seedCol, seedRow, tolerance, grow3D = false) {
        if (this.selected < 0) return 0;
        const s = this.slices[this.selected];
        const seedVal = this.getValueAt(this.selected, seedRow, seedCol);
        if (seedVal === null) return 0;
        const lo = seedVal - tolerance;
        const hi = seedVal + tolerance;
        const rows = s.rows;
        const cols = s.columns;
        const N = this.slices.length;
        const allow3D = grow3D && N >= 2;
        const maxVoxels = allow3D ? 120000 : 40000;
        if (!allow3D) {
            this.pushUndo([
                this.selected
            ]);
            const mask = this.ensureMaskSlice(this.selected);
            const arr = this.pixelSlices[this.selected];
            const visited = new Uint8Array(rows * cols);
            const queue = new Int32Array(maxVoxels);
            let head = 0;
            let tail = 0;
            const startIdx = seedRow * cols + seedCol;
            visited[startIdx] = 1;
            queue[tail++] = startIdx;
            while(head < tail){
                const idx = queue[head++];
                mask[idx] = 1;
                const r = Math.floor(idx / cols);
                const c = idx - r * cols;
                const neighbors = [
                    r > 0 ? idx - cols : -1,
                    r < rows - 1 ? idx + cols : -1,
                    c > 0 ? idx - 1 : -1,
                    c < cols - 1 ? idx + 1 : -1
                ];
                for (const nIdx of neighbors){
                    if (nIdx < 0 || visited[nIdx]) continue;
                    const v = arr[nIdx];
                    if (v >= lo && v <= hi) {
                        visited[nIdx] = 1;
                        if (tail < maxVoxels) queue[tail++] = nIdx;
                    }
                }
            }
            this.renderAll();
            return tail;
        }
        const visitedSlices = new Map();
        const touchedSet = new Set();
        const qZ = new Int32Array(maxVoxels);
        const qR = new Int32Array(maxVoxels);
        const qC = new Int32Array(maxVoxels);
        let head = 0;
        let tail = 0;
        const markVisited = (z, r, c)=>{
            let vs = visitedSlices.get(z);
            if (!vs) {
                vs = new Uint8Array(rows * cols);
                visitedSlices.set(z, vs);
            }
            const idx = r * cols + c;
            if (vs[idx]) return false;
            vs[idx] = 1;
            return true;
        };
        markVisited(this.selected, seedRow, seedCol);
        qZ[tail] = this.selected;
        qR[tail] = seedRow;
        qC[tail] = seedCol;
        tail++;
        while(head < tail){
            const z = qZ[head];
            const r = qR[head];
            const c = qC[head];
            head++;
            touchedSet.add(z);
            const dirs = [
                [
                    0,
                    -1,
                    0
                ],
                [
                    0,
                    1,
                    0
                ],
                [
                    0,
                    0,
                    -1
                ],
                [
                    0,
                    0,
                    1
                ],
                [
                    -1,
                    0,
                    0
                ],
                [
                    1,
                    0,
                    0
                ]
            ];
            for (const [dz, dr, dc] of dirs){
                const nz = z + dz;
                const nr = r + dr;
                const nc = c + dc;
                if (nz < 0 || nz >= N || nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                const v = this.pixelSlices[nz][nr * cols + nc];
                if (v < lo || v > hi) continue;
                if (tail < maxVoxels && markVisited(nz, nr, nc)) {
                    qZ[tail] = nz;
                    qR[tail] = nr;
                    qC[tail] = nc;
                    tail++;
                }
            }
        }
        this.pushUndo(Array.from(touchedSet));
        for(let i = 0; i < tail; i++){
            const m = this.ensureMaskSlice(qZ[i]);
            m[qR[i] * cols + qC[i]] = 1;
        }
        this.renderAll();
        return tail;
    }
    clearPreview() {
        this.previewPane = null;
        this.previewEllipse = null;
        this.previewPolygon = [];
    }
    pruneEmptySlice(zIdx) {
        const m = this.roiMasks.get(zIdx);
        if (!m) return;
        for(let i = 0; i < m.length; i++){
            if (m[i]) return;
        }
        this.roiMasks.delete(zIdx);
    }
    getRoiSummary() {
        let totalVoxels = 0;
        let annotatedSlices = 0;
        let activeSliceVoxels = 0;
        let minSlice = Infinity;
        let maxSlice = -1;
        for (const [z, m] of this.roiMasks){
            let count = 0;
            for(let i = 0; i < m.length; i++){
                if (m[i]) count++;
            }
            if (count > 0) {
                totalVoxels += count;
                annotatedSlices++;
                if (z < minSlice) minSlice = z;
                if (z > maxSlice) maxSlice = z;
                if (z === this.selected) activeSliceVoxels = count;
            }
        }
        return {
            totalVoxels,
            annotatedSlices,
            activeSliceVoxels,
            minSlice: Number.isFinite(minSlice) ? minSlice : -1,
            maxSlice
        };
    }
    getRoiMasks() {
        return this.roiMasks;
    }
    mapGray(val, lower, invWW, invert) {
        let g = (val - lower) * invWW;
        if (g < 0) g = 0;
        else if (g > 255) g = 255;
        return invert ? 255 - g : g;
    }
    rebuildSagittalOffscreen() {
        const N = this.slices.length;
        if (N < 2) return;
        const s0 = this.slices[0];
        const rows = s0.rows;
        const cols = s0.columns;
        const colSpacing = s0.spacing[1];
        const centerCol = this.sagColIndex;
        const halfCols = this.mipEnabled ? Math.max(1, Math.round(this.mipThicknessMm / 2 / Math.max(0.1, colSpacing))) : 0;
        const cStart = Math.max(0, centerCol - halfCols);
        const cEnd = Math.min(cols - 1, centerCol + halfCols);
        const flipAP = s0.col[1] < 0;
        const invert = s0.photometricInterpretation === 'MONOCHROME1';
        this.sagOffscreen.width = rows;
        this.sagOffscreen.height = N;
        const ctx = this.sagOffscreen.getContext('2d');
        const img = ctx.createImageData(rows, N);
        const out = img.data;
        const lower = this.wc - this.ww / 2;
        const invWW = 255 / this.ww;
        for(let y = 0; y < N; y++){
            const sIdx = N - 1 - y;
            const arr = this.pixelSlices[sIdx];
            const dstRow = y * rows;
            for(let r = 0; r < rows; r++){
                const srcRow = flipAP ? rows - 1 - r : r;
                const rowBase = srcRow * cols;
                let val = -Infinity;
                if (halfCols === 0) {
                    val = arr[rowBase + centerCol];
                } else {
                    for(let c = cStart; c <= cEnd; c++){
                        const v = arr[rowBase + c];
                        if (v > val) val = v;
                    }
                }
                const g = this.mapGray(val, lower, invWW, invert);
                const p = (dstRow + r) * 4;
                out[p] = s0.photometricInterpretation==='RGB'?(val>>16)&255:g;
                out[p + 1] = s0.photometricInterpretation==='RGB'?(val>>8)&255:g;
                out[p + 2] = s0.photometricInterpretation==='RGB'?val&255:g;
                out[p + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        this.sagDirty = false;
    }
    rebuildCoronalOffscreen() {
        const N = this.slices.length;
        if (N < 2) return;
        const s0 = this.slices[0];
        const rows = s0.rows;
        const cols = s0.columns;
        const rowSpacing = s0.spacing[0];
        const centerRow = this.corRowIndex;
        const halfRows = this.mipEnabled ? Math.max(1, Math.round(this.mipThicknessMm / 2 / Math.max(0.1, rowSpacing))) : 0;
        const rStart = Math.max(0, centerRow - halfRows);
        const rEnd = Math.min(rows - 1, centerRow + halfRows);
        const invert = s0.photometricInterpretation === 'MONOCHROME1';
        this.corOffscreen.width = cols;
        this.corOffscreen.height = N;
        const ctx = this.corOffscreen.getContext('2d');
        const img = ctx.createImageData(cols, N);
        const out = img.data;
        const lower = this.wc - this.ww / 2;
        const invWW = 255 / this.ww;
        for(let y = 0; y < N; y++){
            const sIdx = N - 1 - y;
            const arr = this.pixelSlices[sIdx];
            const dstRow = y * cols;
            for(let c = 0; c < cols; c++){
                let val = -Infinity;
                if (halfRows === 0) {
                    val = arr[centerRow * cols + c];
                } else {
                    for(let r = rStart; r <= rEnd; r++){
                        const v = arr[r * cols + c];
                        if (v > val) val = v;
                    }
                }
                const g = this.mapGray(val, lower, invWW, invert);
                const p = (dstRow + c) * 4;
                out[p] = s0.photometricInterpretation==='RGB'?(val>>16)&255:g;
                out[p + 1] = s0.photometricInterpretation==='RGB'?(val>>8)&255:g;
                out[p + 2] = s0.photometricInterpretation==='RGB'?val&255:g;
                out[p + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        this.corDirty = false;
    }
    rebuildAxialOffscreen() {
        if (!this.slices.length || this.selected < 0) return;
        const s = this.slices[this.selected];
        const arr = this.pixelSlices[this.selected];
        if (!arr) return;
        const invert = s.photometricInterpretation === 'MONOCHROME1';
        this.axOffscreen.width = s.columns;
        this.axOffscreen.height = s.rows;
        const offCtx = this.axOffscreen.getContext('2d');
        const img = offCtx.createImageData(s.columns, s.rows);
        const out = img.data;
        const lower = this.wc - this.ww / 2;
        const invWW = 255 / this.ww;
        for(let i = 0; i < arr.length; i++){
            const g = this.mapGray(arr[i], lower, invWW, invert);
            const p = i * 4;
            out[p] = s.photometricInterpretation==='RGB'?(arr[i]>>16)&255:g;
            out[p + 1] = s.photometricInterpretation==='RGB'?(arr[i]>>8)&255:g;
            out[p + 2] = s.photometricInterpretation==='RGB'?arr[i]&255:g;
            out[p + 3] = 255;
        }
        offCtx.putImageData(img, 0, 0);
        this.axDirty = false;
    }
    renderSagittal() {
        if (!this.isMultiSlice()) return;
        if (this.sagDirty) this.rebuildSagittalOffscreen();
        const { w: cw, h: ch } = this.resizeCanvasToDisplay(this.sagCanvas);
        const ctx = this.sagCanvas.getContext('2d');
        ctx.fillStyle = '#05090c';
        ctx.fillRect(0, 0, cw, ch);
        const rect = this.getSagittalDrawRect();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.sagOffscreen, rect.x, rect.y, rect.w, rect.h);
        const s0 = this.slices[0];
        const N = this.slices.length;
        const flipAP = s0.col[1] < 0;
        if (this.showMask && this.roiMasks.size) {
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = s0.rows;
            maskCanvas.height = N;
            const mctx = maskCanvas.getContext('2d');
            const mimg = mctx.createImageData(s0.rows, N);
            const md = mimg.data;
            let any = false;
            for (const [z, m] of this.roiMasks){
                const sy = N - 1 - z;
                for(let r = 0; r < s0.rows; r++){
                    if (m[r * s0.columns + this.sagColIndex]) {
                        const sx = flipAP ? s0.rows - 1 - r : r;
                        const p = (sy * s0.rows + sx) * 4;
                        md[p] = 244;
                        md[p + 1] = 67;
                        md[p + 2] = 54;
                        md[p + 3] = 150;
                        any = true;
                    }
                }
            }
            if (any) {
                mctx.putImageData(mimg, 0, 0);
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(maskCanvas, rect.x, rect.y, rect.w, rect.h);
            }
        }
        const relY = (N - 1 - this.selected + 0.5) / N;
        const dispRow = flipAP ? s0.rows - 1 - this.corRowIndex : this.corRowIndex;
        const relX = (dispRow + 0.5) / s0.rows;
        const cy = rect.y + relY * rect.h;
        const cx = rect.x + relX * rect.w;
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rect.x, cy);
        ctx.lineTo(rect.x + rect.w, cy);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
        ctx.setLineDash([
            4,
            4
        ]);
        ctx.beginPath();
        ctx.moveTo(cx, rect.y);
        ctx.lineTo(cx, rect.y + rect.h);
        ctx.stroke();
        ctx.restore();
        if (this.previewPane === 'sag') {
            this.drawPreview(ctx, rect, s0.rows, N);
        }
    }
    renderCoronal() {
        if (!this.isMultiSlice()) return;
        if (this.corDirty) this.rebuildCoronalOffscreen();
        const { w: cw, h: ch } = this.resizeCanvasToDisplay(this.corCanvas);
        const ctx = this.corCanvas.getContext('2d');
        ctx.fillStyle = '#05090c';
        ctx.fillRect(0, 0, cw, ch);
        const rect = this.getCoronalDrawRect();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.corOffscreen, rect.x, rect.y, rect.w, rect.h);
        const s0 = this.slices[0];
        const N = this.slices.length;
        if (this.showMask && this.roiMasks.size) {
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = s0.columns;
            maskCanvas.height = N;
            const mctx = maskCanvas.getContext('2d');
            const mimg = mctx.createImageData(s0.columns, N);
            const md = mimg.data;
            let any = false;
            const rowBase = this.corRowIndex * s0.columns;
            for (const [z, m] of this.roiMasks){
                const sy = N - 1 - z;
                for(let c = 0; c < s0.columns; c++){
                    if (m[rowBase + c]) {
                        const p = (sy * s0.columns + c) * 4;
                        md[p] = 244;
                        md[p + 1] = 67;
                        md[p + 2] = 54;
                        md[p + 3] = 150;
                        any = true;
                    }
                }
            }
            if (any) {
                mctx.putImageData(mimg, 0, 0);
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(maskCanvas, rect.x, rect.y, rect.w, rect.h);
            }
        }
        const relY = (N - 1 - this.selected + 0.5) / N;
        const relX = (this.sagColIndex + 0.5) / s0.columns;
        const cy = rect.y + relY * rect.h;
        const cx = rect.x + relX * rect.w;
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rect.x, cy);
        ctx.lineTo(rect.x + rect.w, cy);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
        ctx.setLineDash([
            4,
            4
        ]);
        ctx.beginPath();
        ctx.moveTo(cx, rect.y);
        ctx.lineTo(cx, rect.y + rect.h);
        ctx.stroke();
        ctx.restore();
        if (this.previewPane === 'cor') {
            this.drawPreview(ctx, rect, s0.columns, N);
        }
    }
    renderAxial() {
        if (!this.slices.length || this.selected < 0) return;
        if (this.axDirty) this.rebuildAxialOffscreen();
        const s = this.slices[this.selected];
        const { w: cw, h: ch } = this.resizeCanvasToDisplay(this.axCanvas);
        const ctx = this.axCanvas.getContext('2d');
        ctx.fillStyle = '#05090c';
        ctx.fillRect(0, 0, cw, ch);
        const rect = this.getAxialDrawRect();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.axOffscreen, rect.x, rect.y, rect.w, rect.h);
        const mask = this.roiMasks.get(this.selected);
        if (this.showMask && mask) {
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = s.columns;
            maskCanvas.height = s.rows;
            const mctx = maskCanvas.getContext('2d');
            const mimg = mctx.createImageData(s.columns, s.rows);
            const md = mimg.data;
            const rows = s.rows;
            const cols = s.columns;
            for(let r = 0; r < rows; r++){
                const base = r * cols;
                for(let c = 0; c < cols; c++){
                    const i = base + c;
                    if (!mask[i]) continue;
                    const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - cols] || !mask[i + cols];
                    const p = i * 4;
                    if (isEdge) {
                        md[p] = 255;
                        md[p + 1] = 213;
                        md[p + 2] = 79;
                        md[p + 3] = 235;
                    } else {
                        md[p] = 244;
                        md[p + 1] = 67;
                        md[p + 2] = 54;
                        md[p + 3] = 115;
                    }
                }
            }
            mctx.putImageData(mimg, 0, 0);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(maskCanvas, rect.x, rect.y, rect.w, rect.h);
        }
        if (this.isMultiSlice()) {
            const sagX = rect.x + (this.sagColIndex + 0.5) / s.columns * rect.w;
            const corY = rect.y + (this.corRowIndex + 0.5) / s.rows * rect.h;
            ctx.save();
            ctx.lineWidth = 1.25;
            ctx.setLineDash([
                5,
                5
            ]);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
            ctx.beginPath();
            ctx.moveTo(sagX, rect.y);
            ctx.lineTo(sagX, rect.y + rect.h);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(74, 222, 128, 0.6)';
            ctx.beginPath();
            ctx.moveTo(rect.x, corY);
            ctx.lineTo(rect.x + rect.w, corY);
            ctx.stroke();
            ctx.restore();
        }
        if (this.previewPane === 'ax') {
            this.drawPreview(ctx, rect, s.columns, s.rows);
        }
    }
    drawPreview(ctx, rect, imgW, imgH) {
        ctx.save();
        ctx.strokeStyle = '#ffeb3b';
        ctx.fillStyle = 'rgba(255, 235, 59, 0.18)';
        ctx.lineWidth = 2;
        if (this.previewEllipse) {
            const { x0, y0, x1, y1 } = this.previewEllipse;
            const cx = rect.x + ((x0 + x1) / 2 + 0.5) / imgW * rect.w;
            const cy = rect.y + ((y0 + y1) / 2 + 0.5) / imgH * rect.h;
            const rx = Math.abs(x1 - x0) / 2 / imgW * rect.w;
            const ry = Math.abs(y1 - y0) / 2 / imgH * rect.h;
            ctx.beginPath();
            ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        } else if (this.previewPolygon.length >= 2) {
            ctx.beginPath();
            this.previewPolygon.forEach((p, idx)=>{
                const px = rect.x + (p.x + 0.5) / imgW * rect.w;
                const py = rect.y + (p.y + 0.5) / imgH * rect.h;
                if (idx === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            });
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }
    renderAll() {
        this.renderSagittal();
        this.renderAxial();
        this.renderCoronal();
    }
}
function rasterizePolygon(pts, width, height, plot) {
    let minY = height - 1;
    let maxY = 0;
    for (const p of pts){
        if (p.y < minY) minY = Math.max(0, Math.floor(p.y));
        if (p.y > maxY) maxY = Math.min(height - 1, Math.ceil(p.y));
    }
    const n = pts.length;
    for(let y = minY; y <= maxY; y++){
        const nodes = [];
        let j = n - 1;
        for(let i = 0; i < n; i++){
            const yi = pts[i].y;
            const yj = pts[j].y;
            if (yi < y && yj >= y || yj < y && yi >= y) {
                nodes.push(pts[i].x + (y - yi) / (yj - yi) * (pts[j].x - pts[i].x));
            }
            j = i;
        }
        nodes.sort((a, b)=>a - b);
        for(let i = 0; i < nodes.length - 1; i += 2){
            const xStart = Math.max(0, Math.ceil(nodes[i]));
            const xEnd = Math.min(width - 1, Math.floor(nodes[i + 1]));
            for(let x = xStart; x <= xEnd; x++){
                plot(x, y);
            }
        }
    }
}
