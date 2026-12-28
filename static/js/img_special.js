// ============================================================
// STATE CHO PHẦN ĐẶC BIỆT
// ============================================================
let currentAlbum = null;
let currentLimit = 12;
const stepLimit = 12;
let renderedLimit = 0;

let lbIdx = 0;
let lbOpen = false;
let currentLbItem = null; // Wrapper .lb-item chứa <img> hoặc <video>

// Preload cache giữ các ảnh lân cận đã giải mã sẵn trong RAM để lướt không khựng
const lbPreloadCache = new Map();

// State animation chuyển slide (pure GPU translate3d, không opacity fade)
let swipeNeighborItem = null;
let swipeNeighborDir = 0;
let swipeSlideWidth = 0;
let slideTransitionTimer = null;
let slideOldItem = null;
let slideCancelNeighbor = null;
let preloadTimer = null;

// Cấu hình zoom / vuốt
const LB_MIN_SCALE = 1;
const LB_MAX_SCALE = 4;
const LB_DOUBLE_TAP_SCALE = 2.2;
const LB_SNAP_RESET_SCALE = 1.08;
const LB_EPS = 0.01;
const LB_SLIDE_GAP = 20;
const LB_SLIDE_DURATION_MS = 260;
const LB_SLIDE_TRANSITION = `transform ${LB_SLIDE_DURATION_MS}ms cubic-bezier(.22,.61,.36,1)`;
const LB_SWIPE_DISTANCE_RATIO = 0.18;
const LB_SWIPE_MIN_DISTANCE = 50;
const LB_SWIPE_FLICK_VELOCITY = 0.35; // px/ms
const LB_EDGE_SWIPE_THRESHOLD = 65;
const LB_TAP_MOVE_THRESHOLD = 10;
const LB_SWIPE_LOCK_THRESHOLD = 8;
const LB_DOUBLE_TAP_DELAY = 300;
const LB_ZOOM_TRANSITION = 'transform 0.25s cubic-bezier(.22,.61,.36,1)';

// State zoom & pan
// committedScale là tỉ lệ đang được render bằng width/height thực của ảnh để giữ độ nét tối đa
let scale = 1;
let committedScale = 1;
let translateX = 0;
let translateY = 0;
let zoomCommitTimer = null;

// State kéo chuột (desktop)
let isMouseDragging = false;
let mouseStartX = 0;
let mouseStartY = 0;

// State cảm ứng hợp nhất (mobile)
let gestureMode = 'none'; // 'none' | 'tap-or-swipe' | 'swipe' | 'pan' | 'pinch' | 'edge-swipe' | 'ignore'
let wasPinchGesture = false;
let touchMoved = false;
let touchStartClientX = 0;
let touchStartClientY = 0;
let touchStartTx = 0;
let touchStartTy = 0;
let touchStartMaxX = 0;
let touchStartMaxY = 0;
let touchDeltaX = 0;
let touchDeltaY = 0;
let lastMoveX = 0;
let lastMoveTime = 0;
let swipeVelocityX = 0;
let edgeSwipeDirection = 0; // -1: vuốt phải ở mép trái (ảnh trước), 1: vuốt trái ở mép phải (ảnh sau)
let edgeSwipeBaseX = 0;

// State pinch 2 ngón
let pinchStartDistance = 0;
let pinchStartScale = 1;
let pinchStartTx = 0;
let pinchStartTy = 0;
let pinchStartMidX = 0;
let pinchStartMidY = 0;

// State double-tap
let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
let lastTouchZoomAt = 0;

const lightboxElement = document.getElementById('lightbox');

// ============================================================
// TRANG CHỦ ALBUM
// ============================================================
function renderAlbums() {
    const g = document.getElementById('album-grid');
    if (!g) return;
    if (typeof ALBUMS === 'undefined' || !ALBUMS.length) return;

    g.innerHTML = ALBUMS.map(a => {
        const imgs = a.media.filter(m => m.type === 'img').slice(0, 4);
        const imgsCount = a.media.filter(m => m.type === 'img').length;
        const vidCount = a.media.filter(m => m.type === 'video').length;
        let thumb = '';
        if (imgs.length >= 4) {
            thumb = `<div class="album-thumb-grid">${imgs.map(i => `<img src="${i.src}" loading="lazy" decoding="async" alt="">`).join('')}</div>`;
        } else {
            const first = a.media[0] || { src: '' };
            thumb = `<img class="album-thumb" src="${first.poster || first.src}" loading="lazy" decoding="async" alt="">`;
        }
        return `
      <div class="album-card" onclick="openAlbum(${a.id})">
        ${thumb}
        <div class="album-info">
          <h3>${a.name}</h3>
          <div class="meta">${a.date}</div>
          <div class="meta">
            <i class="ti ti-photo" style="font-size:13px;vertical-align:-1px"></i>
            ${imgsCount} ảnh ${vidCount > 0 ? ' · ' + vidCount + ' video' : ''}
          </div>
        </div>
      </div>`;
    }).join('');
}

// ============================================================
// MỞ ALBUM & PHÂN TRANG
// ============================================================
function openAlbum(id) {
    currentAlbum = ALBUMS.find(a => a.id === id);
    if (!currentAlbum) return;
    lbPreloadCache.clear();
    currentLimit = 12;
    renderedLimit = 0;
    document.getElementById('media-grid').innerHTML = '';
    document.getElementById('album-title').textContent = currentAlbum.name;
    document.getElementById('album-sub').textContent = currentAlbum.media.length + ' mục';

    renderMedia();

    document.getElementById('album-page').scrollTop = 0;
    document.getElementById('album-page').classList.add('open');
    document.body.style.overflow = 'hidden';
}

function showHome() {
    document.getElementById('album-page').classList.remove('open');
    document.body.style.overflow = '';

    setTimeout(() => {
        const mediaGrid = document.getElementById('media-grid');
        if (mediaGrid) mediaGrid.innerHTML = '';
        const btn = document.getElementById('special-load-more');
        if (btn) btn.remove();
    }, 400);
}

function renderMedia() {
    const g = document.getElementById('media-grid');
    if (!g || !currentAlbum) return;
    const itemsToDisplay = currentAlbum.media.slice(renderedLimit, currentLimit);
    const fragment = document.createDocumentFragment();

    itemsToDisplay.forEach((m, offset) => {
        const i = renderedLimit + offset;
        const wrapper = document.createElement('div');
        if (m.type === 'video') {
            wrapper.innerHTML = `
                <div class="media-item" onclick="openLb(${i})">
                    <video src="${m.src}" poster="${m.poster}" preload="none"></video>
                    <div class="vid-badge"><i class="ti ti-player-play" style="font-size:10px"></i> Video</div>
                </div>`;
        } else {
            wrapper.innerHTML = `
                <div class="media-item" onclick="openLb(${i})">
                    <img src="${m.src}" loading="lazy" decoding="async">
                </div>`;
        }
        fragment.appendChild(wrapper.firstElementChild);
    });

    g.appendChild(fragment);
    renderedLimit = currentLimit;

    let loadMoreBtn = document.getElementById('special-load-more');
    if (currentLimit < currentAlbum.media.length) {
        if (!loadMoreBtn) {
            loadMoreBtn = document.createElement('button');
            loadMoreBtn.id = 'special-load-more';
            loadMoreBtn.className = 'btn btn-primary w-100 my-4';
            loadMoreBtn.style.cssText = 'background: #1d1d1d; color: var(--accent); border: none; padding: 12px; font-size: 18px; border-radius: 5px; cursor: pointer; grid-column: 1 / -1;';
            loadMoreBtn.textContent = 'Xem thêm';
            loadMoreBtn.onclick = () => {
                currentLimit += stepLimit;
                renderMedia();
            };
            g.parentNode.appendChild(loadMoreBtn);
        } else {
            loadMoreBtn.style.display = 'block';
        }
    } else {
        if (loadMoreBtn) loadMoreBtn.style.display = 'none';
    }
}

// ============================================================
// HELPERS CHO ZOOM & PAN SẮC NÉT
// ============================================================
function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function getCurrentLbImg() {
    if (!currentLbItem) return null;
    return currentLbItem.querySelector('img');
}

function isZoomed() {
    return scale > LB_MIN_SCALE + LB_EPS;
}

function getSlideWidth() {
    if (lightboxElement && lightboxElement.clientWidth > 0) {
        return lightboxElement.clientWidth + LB_SLIDE_GAP;
    }
    return window.innerWidth + LB_SLIDE_GAP;
}

function clearZoomCommitTimer() {
    if (zoomCommitTimer !== null) {
        clearTimeout(zoomCommitTimer);
        zoomCommitTimer = null;
    }
}

function clearPreloadTimer() {
    if (preloadTimer !== null) {
        clearTimeout(preloadTimer);
        preloadTimer = null;
    }
}

function schedulePreloadNeighbors(delay = 280) {
    clearPreloadTimer();
    preloadTimer = setTimeout(() => {
        preloadTimer = null;
        preloadLbNeighbors();
    }, delay);
}

function cancelItemAnimations(el) {
    if (!el || typeof el.getAnimations !== 'function') return;
    el.getAnimations().forEach(anim => anim.cancel());
}

function getViewportCenter() {
    const wrapper = document.getElementById('lb-content-wrapper');
    if (wrapper) {
        const rect = wrapper.getBoundingClientRect();
        return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            width: rect.width,
            height: rect.height
        };
    }
    return {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
        width: window.innerWidth,
        height: window.innerHeight
    };
}

// Tính đúng kích thước hiển thị gốc (khi scale = 1, tương đương max-width:90vw; max-height:90vh)
function getBaseImageSize(img) {
    if (!img) return { w: 0, h: 0 };
    const { width: vw, height: vh } = getViewportCenter();
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const ratio = Math.min((vw * 0.9) / img.naturalWidth, (vh * 0.9) / img.naturalHeight, 1);
        return {
            w: img.naturalWidth * ratio,
            h: img.naturalHeight * ratio
        };
    }
    return {
        w: committedScale > 0 ? img.offsetWidth / committedScale : img.offsetWidth,
        h: committedScale > 0 ? img.offsetHeight / committedScale : img.offsetHeight
    };
}

function getPanBounds(img, targetScale = scale) {
    if (!img || targetScale <= LB_MIN_SCALE + LB_EPS) {
        return { maxX: 0, maxY: 0 };
    }
    const { width, height } = getViewportCenter();
    const { w, h } = getBaseImageSize(img);
    const maxX = Math.max(0, (w * targetScale - width) / 2);
    const maxY = Math.max(0, (h * targetScale - height) / 2);
    return { maxX, maxY };
}

function buildZoomTransform(tx = translateX, ty = translateY, visualScale = scale / committedScale) {
    if (Math.abs(visualScale - 1) < 0.0005) {
        return `translate3d(${tx}px, ${ty}px, 0)`;
    }
    return `translate3d(${tx}px, ${ty}px, 0) scale(${visualScale})`;
}

// Chuyển scale hiện tại sang width/height thực để trình duyệt rasterize ảnh ở độ phân giải gốc
function commitImageScale(img) {
    clearZoomCommitTimer();
    if (!img || getCurrentLbImg() !== img) return;

    if (scale <= LB_MIN_SCALE + LB_EPS) {
        scale = LB_MIN_SCALE;
        committedScale = LB_MIN_SCALE;
        translateX = 0;
        translateY = 0;
        img.classList.remove('zoomed');
        img.style.transition = 'none';
        img.style.maxWidth = '';
        img.style.maxHeight = '';
        img.style.width = '';
        img.style.height = '';
        img.style.transform = '';
        return;
    }

    const { w, h } = getBaseImageSize(img);
    if (w <= 0 || h <= 0) return;

    const { maxX, maxY } = getPanBounds(img, scale);
    translateX = clamp(translateX, -maxX, maxX);
    translateY = clamp(translateY, -maxY, maxY);

    committedScale = scale;
    img.classList.add('zoomed');
    img.style.transition = 'none';
    img.style.maxWidth = 'none';
    img.style.maxHeight = 'none';
    img.style.width = `${w * committedScale}px`;
    img.style.height = `${h * committedScale}px`;
    img.style.transform = `translate3d(${translateX}px, ${translateY}px, 0)`;
}

function scheduleCommitImageScale(img, delay = 260) {
    clearZoomCommitTimer();
    zoomCommitTimer = setTimeout(() => {
        zoomCommitTimer = null;
        commitImageScale(img);
    }, delay);
}

function applyImageTransform(img, animate = false, commitDelay = null) {
    if (!img) return;
    cancelItemAnimations(img);
    if (currentLbItem) cancelItemAnimations(currentLbItem);

    if (scale <= LB_MIN_SCALE + LB_EPS) {
        scale = LB_MIN_SCALE;
        translateX = 0;
        translateY = 0;
        img.classList.remove('zoomed');

        if (committedScale <= LB_MIN_SCALE + LB_EPS) {
            committedScale = LB_MIN_SCALE;
            img.style.transition = animate ? LB_ZOOM_TRANSITION : 'none';
            img.style.maxWidth = '';
            img.style.maxHeight = '';
            img.style.width = '';
            img.style.height = '';
            img.style.transform = '';
            if (animate) scheduleCommitImageScale(img, 260);
            return;
        }

        // Đang thu nhỏ từ trạng thái committedScale > 1 -> animate scale mượt rồi mới reset width/height
        img.style.transition = animate ? LB_ZOOM_TRANSITION : 'none';
        img.style.transform = buildZoomTransform(0, 0, LB_MIN_SCALE / committedScale);
        if (animate) {
            scheduleCommitImageScale(img, 260);
        } else {
            commitImageScale(img);
        }
        return;
    }

    const { maxX, maxY } = getPanBounds(img, scale);
    translateX = clamp(translateX, -maxX, maxX);
    translateY = clamp(translateY, -maxY, maxY);

    img.classList.add('zoomed');
    img.style.transition = animate ? LB_ZOOM_TRANSITION : 'none';
    img.style.transform = buildZoomTransform(translateX, translateY, scale / committedScale);

    if (commitDelay !== null) {
        scheduleCommitImageScale(img, commitDelay);
    }
}

function zoomAtPoint(img, targetScale, clientX, clientY, animate = true, commitDelay = null) {
    if (!img) return;
    clearZoomCommitTimer();

    const clampedScale = clamp(targetScale, LB_MIN_SCALE, LB_MAX_SCALE);

    if (clampedScale <= LB_MIN_SCALE + LB_EPS) {
        scale = LB_MIN_SCALE;
        translateX = 0;
        translateY = 0;
        applyImageTransform(img, animate);
        return;
    }

    const center = getViewportCenter();
    const relX = clientX - center.x;
    const relY = clientY - center.y;

    // Giữ điểm ảnh dưới vị trí chạm / con trỏ chuột cố định khi zoom
    const localX = (relX - translateX) / scale;
    const localY = (relY - translateY) / scale;

    scale = clampedScale;
    translateX = relX - localX * scale;
    translateY = relY - localY * scale;

    const finalCommitDelay = commitDelay !== null ? commitDelay : (animate ? 260 : null);
    applyImageTransform(img, animate, finalCommitDelay);
}

function removeSwipeNeighbor() {
    if (swipeNeighborItem) {
        swipeNeighborItem.remove();
        swipeNeighborItem = null;
    }
    swipeNeighborDir = 0;
}

function finalizeSlideTransition() {
    if (slideTransitionTimer !== null) {
        clearTimeout(slideTransitionTimer);
        slideTransitionTimer = null;
    }
    if (slideOldItem) {
        slideOldItem.remove();
        slideOldItem = null;
    }
    if (slideCancelNeighbor) {
        slideCancelNeighbor.remove();
        slideCancelNeighbor = null;
    }
    if (currentLbItem) {
        currentLbItem.style.transition = '';
        currentLbItem.style.transform = '';
        currentLbItem.style.willChange = '';
    }
}

function resetZoomState() {
    clearZoomCommitTimer();
    scale = LB_MIN_SCALE;
    committedScale = LB_MIN_SCALE;
    translateX = 0;
    translateY = 0;
    isMouseDragging = false;
    gestureMode = 'none';
    wasPinchGesture = false;
    touchMoved = false;
    touchDeltaX = 0;
    touchDeltaY = 0;
    edgeSwipeDirection = 0;
    lastTapTime = 0;

    if (currentLbItem) {
        cancelItemAnimations(currentLbItem);
        currentLbItem.style.transition = '';
        currentLbItem.style.transform = '';
        currentLbItem.style.willChange = '';
    }

    const img = getCurrentLbImg();
    if (img) {
        cancelItemAnimations(img);
        img.classList.remove('zoomed');
        img.style.transition = '';
        img.style.maxWidth = '';
        img.style.maxHeight = '';
        img.style.width = '';
        img.style.height = '';
        img.style.transform = '';
    }
}

function getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
}

function getTouchMidpoint(touches) {
    return {
        x: (touches[0].clientX + touches[1].clientX) / 2,
        y: (touches[0].clientY + touches[1].clientY) / 2
    };
}

function isVideoControlArea(target, clientY) {
    if (!target || target.tagName !== 'VIDEO') return false;
    const rect = target.getBoundingClientRect();
    return clientY > rect.bottom - 72;
}

function updateLbHint() {
    const hintEl = document.getElementById('lb-hint');
    if (hintEl && currentAlbum) {
        hintEl.textContent = `${lbIdx + 1} / ${currentAlbum.media.length}`;
    }
}

// ============================================================
// LIGHTBOX: HIỂN THỊ, CAROUSEL MƯỢT VÀ ZOOM
// ============================================================
function openLb(idx) {
    lbIdx = idx;
    lbOpen = true;
    finalizeSlideTransition();
    removeSwipeNeighbor();
    resetZoomState();

    if (lightboxElement) lightboxElement.classList.add('open');
    document.body.classList.add('lightbox-open');
    document.body.style.overflow = 'hidden';

    const container = document.getElementById('lb-content-wrapper');
    if (!container || !currentAlbum) return;
    container.innerHTML = '';

    const m = currentAlbum.media[lbIdx];
    if (!m) return;

    const item = createLbElement(m, true);
    container.appendChild(item);
    currentLbItem = item;
    updateLbHint();
    schedulePreloadNeighbors(120);
}

function closeLb() {
    clearPreloadTimer();
    finalizeSlideTransition();
    removeSwipeNeighbor();
    resetZoomState();

    const container = document.getElementById('lb-content-wrapper');
    if (container) {
        container.innerHTML = '';
    }
    currentLbItem = null;
    lbPreloadCache.clear();

    if (lightboxElement) lightboxElement.classList.remove('open');
    document.body.classList.remove('lightbox-open');
    document.body.style.overflow = '';
    lbOpen = false;
}

function createLbElement(m, autoplayVideo = true) {
    const item = document.createElement('div');
    item.className = 'lb-item';

    if (m.type === 'video') {
        const video = document.createElement('video');
        video.src = m.src;
        video.poster = m.poster || '';
        video.controls = true;
        video.autoplay = autoplayVideo;
        video.playsInline = true;
        item.appendChild(video);
        return item;
    }

    const img = document.createElement('img');
    img.src = m.src;
    img.alt = 'Media Item';
    img.decoding = 'async';
    img.draggable = false;
    item.appendChild(img);
    return item;
}

function pauseVideoInItem(item) {
    if (!item) return;
    const vid = item.querySelector('video');
    if (vid && typeof vid.pause === 'function') {
        vid.pause();
    }
}

function playVideoInItem(item) {
    if (!item) return;
    const vid = item.querySelector('video');
    if (vid && typeof vid.play === 'function') {
        vid.play().catch(() => {});
    }
}

// Hoàn tất chuyển ảnh từ thao tác kéo live carousel (đã có sẵn cả 2 slide trên màn hình)
function commitCarouselSwipe(dir) {
    if (!swipeNeighborItem || !currentLbItem) return;

    const oldItem = currentLbItem;
    const newItem = swipeNeighborItem;
    const slideW = swipeSlideWidth || getSlideWidth();

    swipeNeighborItem = null;
    swipeNeighborDir = 0;

    pauseVideoInItem(oldItem);
    lbIdx += dir;

    clearZoomCommitTimer();
    scale = LB_MIN_SCALE;
    committedScale = LB_MIN_SCALE;
    translateX = 0;
    translateY = 0;
    lastTapTime = 0;

    oldItem.style.willChange = 'transform';
    newItem.style.willChange = 'transform';
    oldItem.style.transition = LB_SLIDE_TRANSITION;
    newItem.style.transition = LB_SLIDE_TRANSITION;
    oldItem.style.transform = `translate3d(${-dir * slideW}px, 0, 0)`;
    newItem.style.transform = 'translate3d(0, 0, 0)';

    currentLbItem = newItem;
    slideOldItem = oldItem;
    updateLbHint();
    playVideoInItem(newItem);

    slideTransitionTimer = setTimeout(() => {
        finalizeSlideTransition();
        schedulePreloadNeighbors(0);
    }, LB_SLIDE_DURATION_MS + 30);
}

// Trả slide về vị trí cũ nếu vuốt chưa đủ ngưỡng
function cancelCarouselSwipe() {
    if (!currentLbItem) {
        removeSwipeNeighbor();
        return;
    }

    const slideW = swipeSlideWidth || getSlideWidth();
    const neighbor = swipeNeighborItem;
    const dir = swipeNeighborDir;
    swipeNeighborItem = null;
    swipeNeighborDir = 0;

    currentLbItem.style.transition = LB_SLIDE_TRANSITION;
    currentLbItem.style.transform = 'translate3d(0, 0, 0)';

    if (neighbor) {
        neighbor.style.transition = LB_SLIDE_TRANSITION;
        neighbor.style.transform = `translate3d(${dir * slideW}px, 0, 0)`;
        slideCancelNeighbor = neighbor;
    }

    slideTransitionTimer = setTimeout(() => {
        finalizeSlideTransition();
    }, LB_SLIDE_DURATION_MS + 30);
}

// Chuyển ảnh bằng nút bấm, bàn phím hoặc edge-swipe khi đang zoom
function lbNav(d) {
    if (!currentAlbum) return false;
    const next = lbIdx + d;
    if (next < 0 || next >= currentAlbum.media.length) return false;

    const container = document.getElementById('lb-content-wrapper');
    if (!container) return false;

    finalizeSlideTransition();
    removeSwipeNeighbor();

    const oldItem = currentLbItem;
    pauseVideoInItem(oldItem);

    lbIdx = next;
    clearZoomCommitTimer();
    scale = LB_MIN_SCALE;
    committedScale = LB_MIN_SCALE;
    translateX = 0;
    translateY = 0;
    isMouseDragging = false;
    gestureMode = 'none';
    wasPinchGesture = false;
    touchMoved = false;
    touchDeltaX = 0;
    touchDeltaY = 0;
    edgeSwipeDirection = 0;
    lastTapTime = 0;

    const slideW = getSlideWidth();
    const newItem = createLbElement(currentAlbum.media[lbIdx], true);
    newItem.style.willChange = 'transform';
    newItem.style.transition = 'none';
    newItem.style.transform = `translate3d(${d * slideW}px, 0, 0)`;
    container.appendChild(newItem);

    // Đọc 1 frame để trình duyệt áp dụng vị trí bắt đầu trước khi trượt
    newItem.getBoundingClientRect();

    if (oldItem) {
        oldItem.style.willChange = 'transform';
        oldItem.style.transition = LB_SLIDE_TRANSITION;
        oldItem.style.transform = `translate3d(${-d * slideW}px, 0, 0)`;
        slideOldItem = oldItem;
    }

    newItem.style.transition = LB_SLIDE_TRANSITION;
    newItem.style.transform = 'translate3d(0, 0, 0)';

    currentLbItem = newItem;
    updateLbHint();

    slideTransitionTimer = setTimeout(() => {
        finalizeSlideTransition();
        schedulePreloadNeighbors(0);
    }, LB_SLIDE_DURATION_MS + 30);

    return true;
}

function preloadLbNeighbors() {
    if (!currentAlbum) return;
    const keep = new Set([lbIdx]);

    [-2, -1, 1, 2].forEach(offset => {
        const idx = lbIdx + offset;
        if (idx < 0 || idx >= currentAlbum.media.length) return;
        keep.add(idx);
        if (lbPreloadCache.has(idx)) return;

        const m = currentAlbum.media[idx];
        if (m && m.type === 'img') {
            const img = new Image();
            img.decoding = 'async';
            img.src = m.src;
            if (typeof img.decode === 'function') {
                img.decode().catch(() => {});
            }
            lbPreloadCache.set(idx, img);
        }
    });

    for (const key of lbPreloadCache.keys()) {
        if (!keep.has(key)) {
            lbPreloadCache.delete(key);
        }
    }
}

// ============================================================
// DESKTOP: DOUBLE-CLICK, WHEEL ZOOM & KÉO ẢNH
// ============================================================
if (lightboxElement) {
    lightboxElement.addEventListener('dblclick', e => {
        if (!lbOpen) return;
        if (performance.now() - lastTouchZoomAt < 500) return;
        if (e.target.closest('button')) return;

        const img = getCurrentLbImg();
        if (!img || e.target !== img) return;

        finalizeSlideTransition();
        if (isZoomed()) {
            zoomAtPoint(img, LB_MIN_SCALE, e.clientX, e.clientY, true);
        } else {
            zoomAtPoint(img, LB_DOUBLE_TAP_SCALE, e.clientX, e.clientY, true);
        }
    });

    lightboxElement.addEventListener('wheel', e => {
        if (!lbOpen) return;
        const img = getCurrentLbImg();
        if (!img) return;

        e.preventDefault();
        finalizeSlideTransition();
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        let nextScale = scale * factor;
        if (nextScale < LB_MIN_SCALE + 0.03) nextScale = LB_MIN_SCALE;
        zoomAtPoint(img, nextScale, e.clientX, e.clientY, false, 110);
    }, { passive: false });

    lightboxElement.addEventListener('mousedown', e => {
        if (!lbOpen || e.button !== 0 || !isZoomed()) return;
        if (e.target.closest('button')) return;

        const img = getCurrentLbImg();
        if (!img) return;

        clearZoomCommitTimer();
        if (Math.abs(scale - committedScale) > LB_EPS) {
            commitImageScale(img);
        }
        cancelItemAnimations(img);
        img.style.transition = 'none';
        isMouseDragging = true;
        mouseStartX = e.clientX - translateX;
        mouseStartY = e.clientY - translateY;
        e.preventDefault();
    });

    // ============================================================
    // MOBILE: XỬ LÝ CẢM ỨNG HỢP NHẤT (PINCH, PAN, DOUBLE-TAP, CAROUSEL)
    // ============================================================
    lightboxElement.addEventListener('touchstart', e => {
        if (!lbOpen) return;
        if (e.target.closest('button')) return;

        // Nếu người dùng chạm lại trong lúc slide trước đang chạy -> kết thúc ngay để thao tác liền mạch
        if (slideTransitionTimer !== null) {
            finalizeSlideTransition();
        }
        removeSwipeNeighbor();

        const img = getCurrentLbImg();

        // 2 ngón: bắt đầu pinch-to-zoom tại điểm giữa 2 ngón
        if (e.touches.length === 2 && img) {
            const dist = getTouchDistance(e.touches);
            if (dist < 10) return;

            clearZoomCommitTimer();
            cancelItemAnimations(img);
            if (currentLbItem) {
                currentLbItem.style.transition = 'none';
                currentLbItem.style.transform = '';
                currentLbItem.style.willChange = '';
            }
            img.style.transition = 'none';

            gestureMode = 'pinch';
            wasPinchGesture = true;
            touchMoved = true;
            lastTapTime = 0;

            const center = getViewportCenter();
            const mid = getTouchMidpoint(e.touches);
            pinchStartDistance = dist;
            pinchStartScale = scale;
            pinchStartTx = translateX;
            pinchStartTy = translateY;
            pinchStartMidX = mid.x - center.x;
            pinchStartMidY = mid.y - center.y;
            return;
        }

        if (e.touches.length !== 1) return;

        const touch = e.touches[0];
        if (isVideoControlArea(e.target, touch.clientY)) {
            gestureMode = 'ignore';
            return;
        }

        touchMoved = false;
        wasPinchGesture = false;
        touchStartClientX = touch.clientX;
        touchStartClientY = touch.clientY;
        lastMoveX = touch.clientX;
        lastMoveTime = performance.now();
        swipeVelocityX = 0;
        touchDeltaX = 0;
        touchDeltaY = 0;
        edgeSwipeDirection = 0;
        swipeSlideWidth = getSlideWidth();

        if (img && isZoomed()) {
            clearZoomCommitTimer();
            if (Math.abs(scale - committedScale) > LB_EPS) {
                commitImageScale(img);
            }
            const { maxX, maxY } = getPanBounds(img, scale);
            touchStartTx = translateX;
            touchStartTy = translateY;
            touchStartMaxX = maxX;
            touchStartMaxY = maxY;
            gestureMode = 'pan';
            cancelItemAnimations(img);
            img.style.transition = 'none';
        } else {
            gestureMode = 'tap-or-swipe';
            if (currentLbItem) {
                currentLbItem.style.transition = 'none';
            }
        }
    }, { passive: true });

    lightboxElement.addEventListener('touchmove', e => {
        if (!lbOpen) return;

        const img = getCurrentLbImg();

        if (gestureMode === 'pinch' && e.touches.length === 2 && img) {
            e.preventDefault();
            const dist = getTouchDistance(e.touches);
            if (!Number.isFinite(dist) || dist < 10 || pinchStartDistance < 10) return;

            const center = getViewportCenter();
            const mid = getTouchMidpoint(e.touches);
            const curMidX = mid.x - center.x;
            const curMidY = mid.y - center.y;

            const nextScale = clamp(pinchStartScale * (dist / pinchStartDistance), LB_MIN_SCALE, LB_MAX_SCALE);
            const localX = (pinchStartMidX - pinchStartTx) / pinchStartScale;
            const localY = (pinchStartMidY - pinchStartTy) / pinchStartScale;

            scale = nextScale;
            translateX = curMidX - localX * nextScale;
            translateY = curMidY - localY * nextScale;

            applyImageTransform(img, false);
            return;
        }

        if (e.touches.length !== 1) return;
        if (gestureMode === 'none' || gestureMode === 'ignore') return;

        const touch = e.touches[0];
        const dx = touch.clientX - touchStartClientX;
        const dy = touch.clientY - touchStartClientY;
        touchDeltaX = dx;
        touchDeltaY = dy;

        if (!touchMoved && Math.hypot(dx, dy) > LB_TAP_MOVE_THRESHOLD) {
            touchMoved = true;
        }

        // Chưa zoom: kéo trực tiếp cả ảnh hiện tại và ảnh kế tiếp song song 1:1 theo ngón tay
        if (gestureMode === 'tap-or-swipe' || gestureMode === 'swipe') {
            if (gestureMode === 'tap-or-swipe' &&
                Math.hypot(dx, dy) > LB_SWIPE_LOCK_THRESHOLD &&
                Math.abs(dx) > Math.abs(dy) * 1.05) {
                gestureMode = 'swipe';
                if (currentLbItem) {
                    currentLbItem.style.willChange = 'transform';
                    currentLbItem.style.transition = 'none';
                }
            }

            if (gestureMode === 'swipe' && currentLbItem) {
                e.preventDefault();

                const now = performance.now();
                const dt = now - lastMoveTime;
                if (dt > 0) {
                    const v = (touch.clientX - lastMoveX) / dt;
                    swipeVelocityX = swipeVelocityX * 0.4 + v * 0.6;
                    lastMoveX = touch.clientX;
                    lastMoveTime = now;
                }

                const wantDir = dx < 0 ? 1 : -1;
                const targetIdx = lbIdx + wantDir;
                const hasNeighbor = currentAlbum && targetIdx >= 0 && targetIdx < currentAlbum.media.length;

                if (swipeNeighborDir !== wantDir) {
                    removeSwipeNeighbor();
                    if (hasNeighbor) {
                        const container = document.getElementById('lb-content-wrapper');
                        if (container) {
                            const neighbor = createLbElement(currentAlbum.media[targetIdx], false);
                            neighbor.style.willChange = 'transform';
                            neighbor.style.transition = 'none';
                            neighbor.style.transform = `translate3d(${wantDir * swipeSlideWidth + dx}px, 0, 0)`;
                            container.appendChild(neighbor);
                            swipeNeighborItem = neighbor;
                            swipeNeighborDir = wantDir;
                        }
                    }
                }

                const visualX = hasNeighbor ? dx : dx * 0.25;
                currentLbItem.style.transform = `translate3d(${visualX}px, 0, 0)`;

                if (swipeNeighborItem) {
                    swipeNeighborItem.style.transform = `translate3d(${swipeNeighborDir * swipeSlideWidth + dx}px, 0, 0)`;
                }
            }
            return;
        }

        // Đang zoom (đã commit width/height sắc nét): pan ảnh 1:1; chạm mép mà vẫn vuốt ngang thì cho chuyển ảnh
        if (gestureMode === 'pan' && img) {
            e.preventDefault();

            const rawX = touchStartTx + dx;
            const rawY = touchStartTy + dy;
            const atLeftEdge = touchStartTx >= touchStartMaxX - 2;
            const atRightEdge = touchStartTx <= -touchStartMaxX + 2;
            const strongHorizontal = Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.3;

            const canGoPrev = lbIdx > 0;
            const canGoNext = currentAlbum && lbIdx < currentAlbum.media.length - 1;

            if (!wasPinchGesture && strongHorizontal) {
                if (atRightEdge && dx < 0 && canGoNext) {
                    gestureMode = 'edge-swipe';
                    edgeSwipeDirection = 1;
                    edgeSwipeBaseX = -touchStartMaxX;
                    translateX = edgeSwipeBaseX;
                    translateY = clamp(rawY, -touchStartMaxY, touchStartMaxY);
                } else if (atLeftEdge && dx > 0 && canGoPrev) {
                    gestureMode = 'edge-swipe';
                    edgeSwipeDirection = -1;
                    edgeSwipeBaseX = touchStartMaxX;
                    translateX = edgeSwipeBaseX;
                    translateY = clamp(rawY, -touchStartMaxY, touchStartMaxY);
                }
            }

            if (gestureMode === 'pan') {
                translateX = clamp(rawX, -touchStartMaxX, touchStartMaxX);
                translateY = clamp(rawY, -touchStartMaxY, touchStartMaxY);
                img.style.transform = buildZoomTransform(translateX, translateY, scale / committedScale);
            }
            return;
        }

        if (gestureMode === 'edge-swipe' && img) {
            e.preventDefault();
            const wrongWay = (edgeSwipeDirection > 0 && dx > 0) || (edgeSwipeDirection < 0 && dx < 0);
            if (wrongWay) {
                gestureMode = 'pan';
                edgeSwipeDirection = 0;
                translateX = clamp(touchStartTx + dx, -touchStartMaxX, touchStartMaxX);
                translateY = clamp(touchStartTy + dy, -touchStartMaxY, touchStartMaxY);
                img.style.transform = buildZoomTransform(translateX, translateY, scale / committedScale);
                return;
            }
            const resistance = dx * 0.4;
            img.style.transform = buildZoomTransform(edgeSwipeBaseX + resistance, translateY, scale / committedScale);
        }
    }, { passive: false });

    function handleTouchFinish(e, isCancel) {
        if (!lbOpen) return;

        const img = getCurrentLbImg();

        if (isCancel) {
            const prevMode = gestureMode;
            gestureMode = 'none';
            wasPinchGesture = false;
            touchMoved = false;
            if (prevMode === 'swipe') {
                cancelCarouselSwipe();
            } else if (img && scale < LB_SNAP_RESET_SCALE) {
                zoomAtPoint(img, LB_MIN_SCALE, 0, 0, true);
            } else if (img && isZoomed()) {
                commitImageScale(img);
            }
            return;
        }

        // Vừa nhấc 1 ngón khỏi thao tác pinch
        if (gestureMode === 'pinch') {
            if (e.touches.length === 1) {
                if (img && scale < LB_SNAP_RESET_SCALE) {
                    zoomAtPoint(img, LB_MIN_SCALE, 0, 0, true);
                    gestureMode = 'ignore';
                } else if (img) {
                    commitImageScale(img);
                    const remaining = e.touches[0];
                    const { maxX, maxY } = getPanBounds(img, scale);
                    touchStartClientX = remaining.clientX;
                    touchStartClientY = remaining.clientY;
                    touchStartTx = translateX;
                    touchStartTy = translateY;
                    touchStartMaxX = maxX;
                    touchStartMaxY = maxY;
                    gestureMode = 'pan';
                    wasPinchGesture = true;
                } else {
                    gestureMode = 'ignore';
                }
                return;
            }

            if (e.touches.length === 0) {
                if (img && scale < LB_SNAP_RESET_SCALE) {
                    zoomAtPoint(img, LB_MIN_SCALE, 0, 0, true);
                } else if (img) {
                    commitImageScale(img);
                }
                gestureMode = 'none';
                wasPinchGesture = false;
                touchMoved = false;
                return;
            }
            return;
        }

        if (e.touches.length > 0) return;

        if (gestureMode === 'ignore') {
            gestureMode = 'none';
            wasPinchGesture = false;
            return;
        }

        // Hoàn tất vuốt carousel khi chưa zoom (hỗ trợ cả kéo xa lẫn hất nhanh)
        if (gestureMode === 'swipe') {
            const distThreshold = Math.max(LB_SWIPE_MIN_DISTANCE, swipeSlideWidth * LB_SWIPE_DISTANCE_RATIO);
            const dir = swipeNeighborDir;
            const matchesDir = (dir > 0 && touchDeltaX < 0) || (dir < 0 && touchDeltaX > 0);
            const velocityToward = dir > 0 ? -swipeVelocityX : swipeVelocityX;

            if (swipeNeighborItem && matchesDir &&
                (Math.abs(touchDeltaX) >= distThreshold || (Math.abs(touchDeltaX) > 20 && velocityToward >= LB_SWIPE_FLICK_VELOCITY))) {
                commitCarouselSwipe(dir);
            } else {
                cancelCarouselSwipe();
            }

            gestureMode = 'none';
            wasPinchGesture = false;
            touchMoved = false;
            return;
        }

        // Hoàn tất vuốt qua mép khi đang zoom
        if (gestureMode === 'edge-swipe') {
            if (Math.abs(touchDeltaX) > LB_EDGE_SWIPE_THRESHOLD && Math.abs(touchDeltaX) > Math.abs(touchDeltaY)) {
                const dir = touchDeltaX < 0 ? 1 : -1;
                if (!lbNav(dir) && img) {
                    applyImageTransform(img, true, 260);
                }
            } else if (img) {
                applyImageTransform(img, true, 260);
            }
            gestureMode = 'none';
            wasPinchGesture = false;
            touchMoved = false;
            return;
        }

        const endedWasPinch = wasPinchGesture;
        const endedMoved = touchMoved;
        gestureMode = 'none';
        wasPinchGesture = false;
        touchMoved = false;

        if (endedWasPinch || endedMoved) return;
        if (!e.changedTouches.length) return;

        // Xử lý double-tap zoom vào / ra đúng vị trí chạm
        const touch = e.changedTouches[0];
        if (!img || e.target !== img) {
            lastTapTime = 0;
            return;
        }

        const now = performance.now();
        if (now - lastTapTime < LB_DOUBLE_TAP_DELAY &&
            Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY) < 35) {
            if (isZoomed()) {
                zoomAtPoint(img, LB_MIN_SCALE, touch.clientX, touch.clientY, true);
            } else {
                zoomAtPoint(img, LB_DOUBLE_TAP_SCALE, touch.clientX, touch.clientY, true);
            }
            lastTapTime = 0;
            lastTouchZoomAt = now;
        } else {
            lastTapTime = now;
            lastTapX = touch.clientX;
            lastTapY = touch.clientY;
        }
    }

    lightboxElement.addEventListener('touchend', e => handleTouchFinish(e, false), { passive: true });
    lightboxElement.addEventListener('touchcancel', e => handleTouchFinish(e, true), { passive: true });
}

document.addEventListener('mousemove', e => {
    if (!isMouseDragging || !lbOpen) return;
    const img = getCurrentLbImg();
    if (!img) return;

    translateX = e.clientX - mouseStartX;
    translateY = e.clientY - mouseStartY;
    applyImageTransform(img, false);
});

document.addEventListener('mouseup', () => {
    isMouseDragging = false;
});

window.addEventListener('resize', () => {
    if (!lbOpen) return;
    const img = getCurrentLbImg();
    if (img && isZoomed()) {
        commitImageScale(img);
    }
});

document.addEventListener('keydown', e => {
    if (!lbOpen) return;
    if (e.key === 'ArrowRight') lbNav(1);
    if (e.key === 'ArrowLeft') lbNav(-1);
    if (e.key === 'Escape') closeLb();
});

function bindLbNavButton(selector, direction) {
    const button = document.querySelector(selector);
    if (!button) return;

    let touchHandled = false;

    button.addEventListener('pointerup', e => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        e.stopPropagation();
        touchHandled = true;
        lbNav(direction);
        setTimeout(() => {
            touchHandled = false;
        }, 400);
    });

    button.addEventListener('click', e => {
        if (touchHandled) {
            e.preventDefault();
            return;
        }
        lbNav(direction);
    });
}

bindLbNavButton('.lb-prev', -1);
bindLbNavButton('.lb-next', 1);

// Khởi chạy
renderAlbums();
