
    let tripCurrentIndex = 0;
    const tripsPerLoad = 3;

    const tripsGrid = document.getElementById('trips-grid');
    const tripsLoadMoreBtn = document.getElementById('trips-load-more-btn');

    // ====================== RESET SCROLL MẠNH ======================
    function resetScrollStrong() {
        const container = document.getElementById('trip-gallery-container');
        if (!container) return;

        container.scrollTop = 0;
        setTimeout(() => container.scrollTop = 0, 10);
        setTimeout(() => container.scrollTo({ top: 0, behavior: 'instant' }), 50);
        setTimeout(() => container.scrollTop = 0, 100);
    }

// ====================== TẠO CARD + CHIA 7:3 ======================
function createTripCard(trip, isNew = false) {
    const card = document.createElement('div');
    card.className = 'trip-card';
    card.setAttribute('data-trip', trip.id);
    
    const photoCount = trip.images.length;

    card.innerHTML = `
        <div class="trip-card-image-wrapper">
            <img src="${trip.cover}" alt="${trip.title}" loading="lazy" decoding="async">
        </div>
        
        <div class="trip-card-content">
            <div class="trip-info">
                <h2>${trip.title}</h2>
                <p>${trip.date}</p>
            </div>
            <div class="trip-photo-count">
                <span>${photoCount}</span>
            </div>
        </div>
    `;

    if (isNew) {
        card.style.opacity = '0';
        card.classList.add('wow', 'fadeInUp');
        card.setAttribute('data-wow-delay', '0.05s');
    }

    card.addEventListener('click', () => openTripGallery(trip));
    return card;
}
    // ====================== LOAD MORE ======================
    function loadMoreTrips() {
        const endIndex = Math.min(tripCurrentIndex + tripsPerLoad, allTrips.length);
        const newCards = [];

        for (let i = tripCurrentIndex; i < endIndex; i++) {
            const card = createTripCard(allTrips[i], true);
            tripsGrid.appendChild(card);
            newCards.push(card);
        }

        tripCurrentIndex = endIndex;

        if (tripCurrentIndex >= allTrips.length && tripsLoadMoreBtn) {
            tripsLoadMoreBtn.style.display = 'none';
        }

        setTimeout(() => {
            newCards.forEach(card => {
                card.style.opacity = '1';
                card.classList.add('animated');
            });
        }, 10);
    }

    // ====================== MỞ MODAL ======================
    function openTripGallery(trip) {
    const tripModal = document.getElementById('trip-modal');
    const tripModalTitle = document.getElementById('trip-modal-title');
    const tripMasonryGallery = document.getElementById('trip-masonry-gallery');
    const loadingEl = document.getElementById('trip-gallery-loading');

    if (tripModalTitle) tripModalTitle.textContent = trip.title;

    if (tripMasonryGallery) {
        tripMasonryGallery.innerHTML = '';
        tripMasonryGallery.classList.add('loading-state');
        loadingEl.classList.add('active');

        const fragment = document.createDocumentFragment();
        const imgEls = [];

        // Chỉ chờ N ảnh đầu load xong rồi ẩn loading, còn lại lazy load như cũ
        const eagerCount = Math.min(4, trip.images.length);
        let loadedCount = 0;

        function checkAllLoaded() {
            loadedCount++;
            if (loadedCount >= eagerCount) {
                loadingEl.classList.remove('active');
                tripMasonryGallery.classList.remove('loading-state');
            }
        }

        trip.images.forEach((src, index) => {
            const img = document.createElement('img');
            img.alt = trip.title;
            img.decoding = 'async';

            if (index < eagerCount) {
                img.loading = 'eager';
                img.onload = checkAllLoaded;
                img.onerror = checkAllLoaded; // tránh kẹt loading nếu ảnh lỗi
                img.src = src;
            } else {
                img.loading = 'lazy';
                img.dataset.src = src;
                img.classList.add('lazy-trip-img');
            }
            imgEls.push(img);
            fragment.appendChild(img);
        });

        tripMasonryGallery.appendChild(fragment);

        // Lazy load phần còn lại khi cuộn tới
        const lazyImgs = tripMasonryGallery.querySelectorAll('.lazy-trip-img');
        if (lazyImgs.length) {
            const observer = new IntersectionObserver((entries, obs) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const img = entry.target;
                        img.src = img.dataset.src;
                        img.classList.remove('lazy-trip-img');
                        obs.unobserve(img);
                    }
                });
            }, { root: document.getElementById('trip-gallery-container'), rootMargin: '200px' });

            lazyImgs.forEach(img => observer.observe(img));
        }

        // Phòng trường hợp ảnh load quá lâu / bị treo -> tự ẩn loading sau X giây
        setTimeout(() => {
            loadingEl.classList.remove('active');
            tripMasonryGallery.classList.remove('loading-state');
        }, 8000);
    }

    if (tripModal) {
        tripModal.style.display = 'flex';
        resetScrollStrong();
        setTimeout(resetScrollStrong, 150);
    }
}
    // ====================== KHỞI TẠO ======================
    function initTrips() {
        if (!tripsGrid || !allTrips) return;

        tripsGrid.innerHTML = '';

        const initialLoad = Math.min(tripsPerLoad, allTrips.length);
        for (let i = 0; i < initialLoad; i++) {
            const card = createTripCard(allTrips[i], false);
            tripsGrid.appendChild(card);
        }

        tripCurrentIndex = initialLoad;

        if (tripsLoadMoreBtn) {
            if (tripCurrentIndex >= allTrips.length) {
                tripsLoadMoreBtn.style.display = 'none';
            }
            tripsLoadMoreBtn.addEventListener('click', loadMoreTrips);
        }

        // Modal events
        const tripModal = document.getElementById('trip-modal');
        const closeBtnTrip = document.querySelector('.close-btn-trip');

        if (closeBtnTrip && tripModal) {
            closeBtnTrip.addEventListener('click', () => tripModal.style.display = 'none');
            tripModal.addEventListener('click', (e) => {
                if (e.target === tripModal) tripModal.style.display = 'none';
            });
        }
    }

    // ====================== KHỞI TẠO TOÀN BỘ ======================
    document.addEventListener('DOMContentLoaded', () => {
        initGallery();     // Gallery KH cũ của bạn
        initTrips();       // Trips
    });
