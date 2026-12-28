// ============================================================
// STATE CHO PHẦN ĐẶC BIỆT
// ============================================================
let currentAlbum = null;
let currentLimit = 12;
const stepLimit = 12;
let renderedLimit = 0;
let lbIdx = 0;
let lbOpen = false;
let lbTouchStartX = 0;
let lbTouchStartY = 0;
let lbTouchMoved = false;
let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
let lastTouchZoomAt = 0;
const activePointers = new Map();
let pointerPinchActive = false;
let pointerPinchDistance = 0;
let pointerPinchScale = 1;
let ignorePointerEnd = false;
let lbTransitionToken = 0;
let scale = 1;
let translateX = 0;
let translateY = 0;
let isDragging = false;
let startX = 0;
let startY = 0;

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
// LIGHTBOX: HIỂN THỊ VÀ ZOOM NÉT CĂNG
// ============================================================
function openLb(idx) {
    lbIdx = idx;
    lbOpen = true;
    resetZoomState();

    const lightbox = document.getElementById('lightbox');
    if (lightbox) lightbox.classList.add('open');
    document.body.classList.add('lightbox-open');
    document.body.style.overflow = 'hidden';

    renderCurrentLbItem();
}

function closeLb() {
    resetZoomState();
    const lightbox = document.getElementById('lightbox');
    if (lightbox) lightbox.classList.remove('open');
    document.body.classList.remove('lightbox-open');
    document.body.style.overflow = '';
    lbOpen = false;
}

function lbNav(d) {
    if (!currentAlbum) return;
    const next = lbIdx + d;
    if (next < 0 || next >= currentAlbum.media.length) return;
    lbIdx = next;
    resetZoomState();
    renderCurrentLbItem(d);
}

function createLbElement(m) {
    if (m.type === 'video') {
        const video = document.createElement('video');
        video.src = m.src;
        video.poster = m.poster || '';
        video.controls = true;
        video.autoplay = true;
        video.style.cssText = 'max-width:85vw;max-height:85vh;border-radius:5px';
        return video;
    }

    const img = document.createElement('img');
    img.src = m.src;
    img.alt = 'Media Item';
    img.decoding = 'async';
    img.style.cssText = 'width:auto;height:auto;max-width:90vw;max-height:90vh;object-fit:contain;border-radius:5px';
    return img;
}

function renderCurrentLbItem(direction = 0) {
    const container = document.getElementById('lb-content-wrapper');
    const hintEl = document.getElementById('lb-hint');
    if (!container || !currentAlbum) return;

    const m = currentAlbum.media[lbIdx];
    if (!m) return;

    const existingItems = container.querySelectorAll('.lb-item');
    const oldItem = existingItems.length ? existingItems[existingItems.length - 1] : null;
    existingItems.forEach(item => {
        if (item !== oldItem) item.remove();
    });

    const nextItem = createLbElement(m);
    const token = ++lbTransitionToken;

    nextItem.classList.add('lb-item');
    container.appendChild(nextItem);

    if (!oldItem || direction === 0) {
        container.querySelectorAll('.lb-item:not(:last-child)').forEach(item => item.remove());
        nextItem.style.opacity = '1';
    } else {
        const enterX = direction > 0 ? 90 : -90;
        const leaveX = direction > 0 ? -90 : 90;

        oldItem.animate([
            { opacity: 1, transform: 'translateX(0)' },
            { opacity: 0, transform: `translateX(${leaveX}px)` }
        ], { duration: 320, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'forwards' });

        nextItem.animate([
            { opacity: 0, transform: `translateX(${enterX}px)` },
            { opacity: 1, transform: 'translateX(0)' }
        ], { duration: 420, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'forwards' }).finished.then(() => {
            if (token !== lbTransitionToken) return;
            oldItem.remove();
            nextItem.style.opacity = '1';
            nextItem.style.transform = '';
        }).catch(() => {
            if (token !== lbTransitionToken) return;
            oldItem.remove();
            nextItem.style.opacity = '1';
            nextItem.style.transform = '';
        });
    }

    if (hintEl) {
        hintEl.textContent = `${lbIdx + 1} / ${currentAlbum.media.length}`;
    }

    preloadLbNeighbors();
}

function preloadLbNeighbors() {
    if (!currentAlbum) return;
    [-1, 1].forEach(offset => {
        const next = currentAlbum.media[lbIdx + offset];
        if (next && next.type === 'img') {
            const img = new Image();
            img.decoding = 'async';
            img.src = next.src;
        }
    });
}

function resetZoomState() {
    scale = 1;
    translateX = 0;
    translateY = 0;
    isDragging = false;

    const img = document.querySelector('#lb-content-wrapper img');
    if (img) {
        img.classList.remove('zoomed');
        img.style.transform = '';
        img.style.width = '';
        img.style.height = '';
    }
}

function updateImageTransform(img) {
    if (!img) return;

    if (scale === 1) {
        translateX = 0;
        translateY = 0;
        img.classList.remove('zoomed');
        img.style.transform = '';
        return;
    }

    img.classList.add('zoomed');
    const overflowX = Math.max(0, (img.offsetWidth * scale - window.innerWidth) / 2);
    const overflowY = Math.max(0, (img.offsetHeight * scale - window.innerHeight) / 2);
    const maxX = overflowX + 150;
    const maxY = overflowY + 150;

    translateX = Math.max(-maxX, Math.min(maxX, translateX));
    translateY = Math.max(-maxY, Math.min(maxY, translateY));

    requestAnimationFrame(() => {
        img.style.transform = `translate3d(${translateX}px, ${translateY}px, 0px) scale(${scale})`;
    });
}

document.addEventListener('dblclick', e => {
    if (!lbOpen) return;
    if (performance.now() - lastTouchZoomAt < 500) return;
    const img = document.querySelector('#lb-content-wrapper img');
    if (!img || e.target !== img) return;

    scale = scale === 1 ? (window.innerWidth <= 768 ? 1.1 : 1.8) : 1;
    translateX = 0;
    translateY = 0;
    updateImageTransform(img);
});

document.addEventListener('mousedown', e => {
    if (!lbOpen || scale === 1) return;
    const img = document.querySelector('#lb-content-wrapper img');
    if (!img || e.target !== img) return;

    isDragging = true;
    startX = e.clientX - translateX;
    startY = e.clientY - translateY;
    e.preventDefault();
});

document.addEventListener('mousemove', e => {
    if (!isDragging || !lbOpen) return;
    const img = document.querySelector('#lb-content-wrapper img');
    if (!img) return;

    translateX = e.clientX - startX;
    translateY = e.clientY - startY;
    updateImageTransform(img);
});

document.addEventListener('mouseup', () => {
    isDragging = false;
});

function getPointerDistance() {
    const pointers = [...activePointers.values()];
    if (pointers.length < 2) return 0;
    const dx = pointers[0].clientX - pointers[1].clientX;
    const dy = pointers[0].clientY - pointers[1].clientY;
    return Math.hypot(dx, dy);
}

const lightboxElement = document.getElementById('lightbox');

lightboxElement.addEventListener('pointerdown', e => {
    if (!lbOpen || e.pointerType === 'mouse') return;
    if (e.target.closest('button')) return;

    activePointers.set(e.pointerId, {
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY
    });

    if (activePointers.size === 2) {
        pointerPinchActive = true;
        isDragging = false;
        pointerPinchDistance = getPointerDistance();
        pointerPinchScale = scale;
        return;
    }

    if (activePointers.size !== 1) return;

    lbTouchStartX = e.screenX;
    lbTouchStartY = e.screenY;
    lbTouchMoved = false;

    if (scale > 1) {
        isDragging = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
    }
});

lightboxElement.addEventListener('pointermove', e => {
    if (!lbOpen) return;
    if (!activePointers.has(e.pointerId)) return;

    activePointers.set(e.pointerId, {
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY
    });

    if (activePointers.size === 2 && pointerPinchActive) {
        e.preventDefault();
        const distance = getPointerDistance();
        scale = Math.max(1, Math.min(3, pointerPinchScale * distance / pointerPinchDistance));
        updateImageTransform(document.querySelector('#lb-content-wrapper img'));
        lbTouchMoved = true;
        return;
    }

    if (activePointers.size !== 1) return;
    if (Math.abs(e.screenX - lbTouchStartX) > 10 ||
        Math.abs(e.screenY - lbTouchStartY) > 10) {
        lbTouchMoved = true;
    }

    if (isDragging && scale > 1) {
        e.preventDefault();
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        updateImageTransform(document.querySelector('#lb-content-wrapper img'));
    }
});

lightboxElement.addEventListener('pointerup', e => {
    if (!lbOpen) return;
    activePointers.delete(e.pointerId);

    if (pointerPinchActive) {
        pointerPinchActive = false;
        isDragging = false;
        ignorePointerEnd = true;
        if (scale < 1.05) {
            scale = 1;
            updateImageTransform(document.querySelector('#lb-content-wrapper img'));
        }
        return;
    }

    if (ignorePointerEnd) {
        ignorePointerEnd = false;
        return;
    }

    isDragging = false;
    if (lbTouchMoved) return;

    const deltaX = lbTouchStartX - e.screenX;
    const deltaY = lbTouchStartY - e.screenY;

    if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > Math.abs(deltaY)) {
        lbNav(deltaX > 0 ? 1 : -1);
        return;
    }

    const now = performance.now();
    if (now - lastTapTime < 320 &&
        Math.abs(e.screenX - lastTapX) < 30 &&
        Math.abs(e.screenY - lastTapY) < 30) {
        scale = scale === 1 ? 1.1 : 1;
        translateX = 0;
        translateY = 0;
        updateImageTransform(document.querySelector('#lb-content-wrapper img'));
        lastTapTime = 0;
        lastTouchZoomAt = performance.now();
    } else {
        lastTapTime = now;
        lastTapX = e.screenX;
        lastTapY = e.screenY;
    }
});

lightboxElement.addEventListener('pointercancel', e => {
    activePointers.delete(e.pointerId);
    pointerPinchActive = false;
    isDragging = false;
});

document.addEventListener('keydown', e => {
    if (!lbOpen) return;
    if (e.key === 'ArrowRight') lbNav(1);
    if (e.key === 'ArrowLeft') lbNav(-1);
    if (e.key === 'Escape') closeLb();
});

// Khởi chạy
renderAlbums();