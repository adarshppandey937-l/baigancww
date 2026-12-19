import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  FolderOpen,
  Layers,
  LayoutGrid,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';

interface Batch {
  batch_id: number | string;
  batch_name: string;
  batch_image?: string;
}

type ActiveTab = 'new' | 'wishlist';

const LOGO_URL =
  'https://i.postimg.cc/wv3RgCjh/Screenshot-2026-07-30-13-33-52-41-948cd9899890cbd5c2798760b2b95377.jpg';
const LOCAL_LOGO_FALLBACK = '/pandey_ji_logo.jpg';
const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029VbDcWLp8PgsHZKtwRd0z';
const BATCHES_CACHE_KEY = 'pandey_ji_batches_cache';
const FALLBACK_BATCH_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='225' viewBox='0 0 400 225'%3E%3Crect width='400' height='225' fill='%231a1a1a'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23FACC15' font-family='sans-serif' font-size='22' font-weight='800' letter-spacing='2'%3EPANDEY JI%3C/text%3E%3C/svg%3E";
const ITEMS_PER_PAGE = 12;

function readStoredWishlist(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('nextbee_wishlist') || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.59 5.96L0 24l6.33-1.66a11.86 11.86 0 0 0 5.73 1.46h.01c6.55 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42ZM12.06 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.75.98 1-3.66-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 6.99 2.9a9.82 9.82 0 0 1 2.9 6.99c0 5.46-4.44 9.9-9.89 9.9Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
    </svg>
  );
}

export default function App() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [currentTab, setCurrentTab] = useState<ActiveTab>('new');
  const [searchQuery, setSearchQuery] = useState('');
  const [displayLimit, setDisplayLimit] = useState(ITEMS_PER_PAGE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [wishlist, setWishlist] = useState<string[]>(readStoredWishlist);
  const [showWhatsappPopup, setShowWhatsappPopup] = useState(true);

  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [logoSrc, setLogoSrc] = useState(LOGO_URL);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  };

  const fetchBatches = async () => {
    try {
      setLoadError(false);
      let response = await fetch('/api/batches', { cache: 'no-store' });
      if (!response.ok) {
        response = await fetch('/batches-cache.json', { cache: 'no-store' });
      }
      if (!response.ok) throw new Error('Failed to load batches');
      const rawData = await response.json();
      const list = Array.isArray(rawData) ? rawData : [];
      setBatches(list);
      if (list.length > 0) {
        try {
          localStorage.setItem(BATCHES_CACHE_KEY, JSON.stringify(list));
        } catch {
          // ignore storage quota errors
        }
      }
      setLoading(false);
    } catch {
      try {
        const staticResponse = await fetch('/batches-cache.json', { cache: 'no-store' });
        if (staticResponse.ok) {
          const staticData = await staticResponse.json();
          if (Array.isArray(staticData) && staticData.length > 0) {
            setBatches(staticData);
            setLoadError(false);
            setLoading(false);
            return;
          }
        }
      } catch {
        // ignore static fallback errors
      }
      try {
        const cached = JSON.parse(localStorage.getItem(BATCHES_CACHE_KEY) || '[]');
        if (Array.isArray(cached) && cached.length > 0) {
          setBatches(cached);
          setLoadError(false);
          setLoading(false);
          return;
        }
      } catch {
        // ignore parse errors
      }
      setLoadError(true);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBatches();
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleSwitchTab = (tabName: ActiveTab) => {
    setCurrentTab(tabName);
    setSearchQuery('');
    setDisplayLimit(ITEMS_PER_PAGE);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setDisplayLimit(ITEMS_PER_PAGE);
  };

  const clearSearch = () => {
    setSearchQuery('');
    setDisplayLimit(ITEMS_PER_PAGE);
    searchInputRef.current?.focus();
  };

  const toggleEnroll = (batchId: string | number) => {
    const id = String(batchId);
    setWishlist((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
      if (!exists) {
        showToast('Enrolled in batch!', 'success');
      }
      localStorage.setItem('nextbee_wishlist', JSON.stringify(next));
      return next;
    });
  };

  const handleStudyClick = (batchId: string | number) => {
    const id = String(batchId);
    window.location.href = `/content.html?id=${encodeURIComponent(id)}`;
  };

  const handleLoadMore = () => {
    if (loadingMore) return;
    setLoadingMore(true);
    window.setTimeout(() => {
      setDisplayLimit((prev) => prev + ITEMS_PER_PAGE);
      setLoadingMore(false);
    }, 300);
  };

  const filteredBatches = useMemo(() => {
    let source: Batch[];
    if (currentTab === 'wishlist') {
      const uniqueBatches = Array.from(
        new Map(batches.map((item) => [String(item.batch_id), item])).values()
      );
      source = uniqueBatches.filter((batch) => wishlist.includes(String(batch.batch_id)));
    } else {
      source = batches;
    }

    const query = searchQuery.toLowerCase().trim();
    if (!query) return source;
    return source.filter(
      (batch) =>
        String(batch.batch_name || '')
          .toLowerCase()
          .includes(query) || String(batch.batch_id).includes(query)
    );
  }, [batches, currentTab, searchQuery, wishlist]);

  const visibleBatches = filteredBatches.slice(0, displayLimit);

  return (
    <>
      {toast && (
        <div
          className={`fixed top-6 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-2.5 px-4 py-2.5 rounded-lg font-medium text-sm border toast-enter ${
            toast.type === 'success'
              ? 'bg-green-950/90 border-green-800 text-green-400'
              : 'bg-red-950/90 border-red-800 text-red-400'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertCircle className="w-4 h-4" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {showWhatsappPopup && (
        <div
          className="fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setShowWhatsappPopup(false)}
        >
          <div
            className="modal-glass w-full max-w-sm rounded-3xl p-6 md:p-7 relative overflow-hidden text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowWhatsappPopup(false)}
              className="absolute top-4 right-4 text-stone-500 hover:text-white transition-colors"
              aria-label="Close popup"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative w-16 h-16 mx-auto mb-4">
              <img
                src={logoSrc}
                alt="PANDEY JI"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (logoSrc !== LOCAL_LOGO_FALLBACK) {
                    setLogoSrc(LOCAL_LOGO_FALLBACK);
                  }
                }}
                className="w-full h-full rounded-full object-cover border border-white/15"
              />
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#25D366] text-black flex items-center justify-center border-2 border-[#121212]">
                <WhatsAppIcon className="w-3.5 h-3.5" />
              </span>
            </div>

            <h2 className="text-xl font-black text-white font-syne mb-2 uppercase tracking-wide">
              Join WhatsApp Channel
            </h2>
            <p className="text-xs text-stone-400 leading-relaxed mb-6">
              Latest batches, PDFs aur updates sabse pehle pane ke liye{' '}
              <span className="text-themeYellow font-semibold">PANDEY JI</span> WhatsApp channel
              join karein.
            </p>

            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setShowWhatsappPopup(false)}
              className="w-full bg-[#25D366] hover:bg-[#20bd5a] text-black font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors shadow-lg btn-click-effect"
            >
              <WhatsAppIcon className="w-4 h-4" />
              Join Channel
            </a>

            <button
              type="button"
              onClick={() => setShowWhatsappPopup(false)}
              className="mt-3 w-full py-2 text-xs font-semibold text-stone-400 hover:text-white transition-colors"
            >
              Continue to Website
            </button>
          </div>
        </div>
      )}

      <nav className="w-full z-40 nav-glass h-[70px] sticky top-0">
        <div className="max-w-[90rem] mx-auto px-4 sm:px-6 h-full flex items-center justify-between">
          <div
            className="flex items-center gap-3 cursor-pointer btn-click-effect"
            onClick={() => window.location.reload()}
          >
            <div className="w-9 h-9 bg-black border border-white/10 rounded-full flex items-center justify-center relative z-10 overflow-hidden shrink-0">
              <img
                src={logoSrc}
                alt="PANDEY JI Logo"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (logoSrc !== LOCAL_LOGO_FALLBACK) {
                    setLogoSrc(LOCAL_LOGO_FALLBACK);
                  }
                }}
                className="w-full h-full object-cover"
              />
            </div>
            <h1 className="text-xl font-black tracking-wider text-white font-syne whitespace-nowrap shrink-0">
              PANDEY <span className="text-themeYellow">JI</span>
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleSwitchTab('new')}
              className="text-white hover:text-themeYellow font-bold text-sm transition-colors flex items-center gap-2 btn-click-effect whitespace-nowrap shrink-0"
            >
              <LayoutGrid className="w-4 h-4" /> Batches
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('wishlist')}
              className="text-stone-400 hover:text-white font-bold text-sm transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Bookmark className="w-4 h-4" /> My Enrollments
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleSwitchTab('wishlist')}
              className="md:hidden text-stone-300 p-2 border border-white/10 rounded-lg hover:text-themeYellow hover:border-themeYellow transition-colors btn-click-effect relative bg-white/5"
              aria-label="My Enrollments"
            >
              <Bookmark className="w-5 h-5" />
              {wishlist.length > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-themeGreen rounded-full" />
              )}
            </button>

            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-[#25D366] hover:bg-[#20bd5a] text-black px-3.5 py-2 rounded-lg text-xs font-bold tracking-wider flex items-center gap-1.5 transition-colors btn-click-effect whitespace-nowrap shrink-0"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" /> WhatsApp
            </a>
          </div>
        </div>
      </nav>

      <main className="flex-1 w-full max-w-[90rem] mx-auto px-4 sm:px-6 pt-8 relative z-10">
        <div
          className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-6 fade-in-pop"
          style={{ animationDelay: '50ms' }}
        >
          <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto hide-scroll w-full md:w-auto p-1 bg-[#121212] rounded-xl border border-white/5 shadow-inner">
            <button
              type="button"
              onClick={() => handleSwitchTab('new')}
              className={`shrink-0 px-3 sm:px-5 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-sm font-bold transition-all border flex items-center gap-1.5 ${
                currentTab === 'new'
                  ? 'bg-white/10 text-white border-white/10'
                  : 'bg-transparent text-stone-400 hover:text-stone-200 border-transparent'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-themeYellow" />
              Latest <span className="hidden sm:inline">Batches</span>
              {batches.length > 0 && (
                <span className="bg-themeYellow text-black text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded">
                  {batches.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab('wishlist')}
              className={`shrink-0 px-3 sm:px-5 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-sm font-bold transition-all border flex items-center gap-1.5 ${
                currentTab === 'wishlist'
                  ? 'bg-white/10 text-white border-white/10'
                  : 'bg-transparent text-stone-400 hover:text-stone-200 border-transparent'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">My </span>Enrolled
              {wishlist.length > 0 && (
                <span className="bg-themeGreen text-black text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded">
                  {wishlist.length}
                </span>
              )}
            </button>
          </div>

          <div className="relative w-full md:w-[350px]">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-stone-500" />
            </div>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search batches..."
              className="w-full bg-[#121212] border border-white/10 text-white text-sm rounded-lg block pl-10 pr-10 py-2.5 transition-all placeholder:text-stone-600 focus:outline-none focus:border-themeYellow/50 focus:bg-[#1a1a1a]"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-500 hover:text-white transition-colors"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {!loading && !loadError && (
          <div className="flex items-center justify-between mb-6 px-1 text-xs text-stone-400 fade-in-pop">
            <div className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-themeYellow" />
              <span>
                Showing <strong className="text-white">{visibleBatches.length}</strong> of{' '}
                <strong className="text-themeYellow">{filteredBatches.length}</strong> batches
              </span>
            </div>
            <span className="text-[11px] text-stone-500 font-medium">
              Total Batches: {batches.length}
            </span>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-themeYellow mb-3" />
            <p className="text-stone-400 font-medium text-sm">Loading batches...</p>
          </div>
        )}

        {!loading && loadError && (
          <div className="text-center py-20">
            <AlertCircle className="w-8 h-8 text-stone-600 mx-auto mb-2" />
            <p className="text-stone-400 font-medium text-sm">Failed to load batches</p>
          </div>
        )}

        {!loading && !loadError && visibleBatches.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {visibleBatches.map((batch, index) => {
              const id = String(batch.batch_id);
              const isEnrolled = wishlist.includes(id);
              const imgUrl =
                batch.batch_image && batch.batch_image.trim() !== ''
                  ? batch.batch_image
                  : FALLBACK_BATCH_IMAGE;
              const delay = `${(index % ITEMS_PER_PAGE) * 30}ms`;

              return (
                <div
                  key={id}
                  className="premium-card rounded-xl overflow-hidden fade-in-pop group flex flex-col relative"
                  style={{ animationDelay: delay }}
                >
                  <div className="relative w-full aspect-[16/9] overflow-hidden bg-black border-b border-white/5">
                    <img
                      src={imgUrl}
                      alt={batch.batch_name || ''}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src !== FALLBACK_BATCH_IMAGE) {
                          target.src = FALLBACK_BATCH_IMAGE;
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90 group-hover:opacity-100"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#121212] via-transparent to-transparent opacity-90" />
                    <div className="absolute top-3 right-3 bg-themeGreen/20 backdrop-blur-md border border-themeGreen/30 px-2 py-1 rounded flex items-center justify-center z-10 shadow-sm">
                      <span className="text-themeGreen text-[9px] font-black tracking-widest uppercase">
                        PREMIUM
                      </span>
                    </div>
                  </div>

                  <div className="p-5 flex flex-col flex-1 relative z-20">
                    <div className="text-[10px] text-themeYellow font-bold tracking-wider mb-2 uppercase">
                      BATCH #{id}
                    </div>
                    <h3 className="text-gray-200 font-semibold text-sm leading-relaxed mb-4 line-clamp-2 group-hover:text-white transition-colors">
                      {batch.batch_name || ''}
                    </h3>
                    <div className="flex items-center justify-between mt-auto pt-4 border-t border-white/5">
                      <div>
                        {isEnrolled ? (
                          <button
                            type="button"
                            onClick={() => toggleEnroll(id)}
                            className="bg-themeGreen/10 text-themeGreen border border-themeGreen/20 px-3 py-1.5 rounded text-[11px] font-bold tracking-wider flex items-center gap-1.5 hover:bg-themeGreen/20 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" /> ENROLLED
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleEnroll(id)}
                            className="bg-themeGreen hover:bg-emerald-400 text-black px-3 py-1.5 rounded text-[11px] font-bold tracking-wider flex items-center gap-1.5 transition-colors btn-click-effect shadow-md"
                          >
                            <Plus className="w-3.5 h-3.5" /> ENROLL
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStudyClick(id)}
                        className="bg-themeYellow hover:bg-yellow-400 text-black px-4 py-2 rounded text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors btn-click-effect shadow-md whitespace-nowrap"
                      >
                        Let&apos;s Study <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && !loadError && visibleBatches.length < filteredBatches.length && (
          <div className="w-full flex justify-center mt-10 mb-6 fade-in-pop">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="px-8 py-2.5 bg-[#121212] border border-white/10 hover:border-white/30 rounded-lg text-white font-semibold text-sm transition-all btn-click-effect flex items-center gap-2 disabled:opacity-70"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-stone-400" /> Loading
                </>
              ) : (
                <>
                  Load More <ChevronDown className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}

        {!loading && !loadError && filteredBatches.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center fade-in-pop">
            <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mb-4 border border-white/5">
              <FolderOpen className="w-8 h-8 text-stone-600" />
            </div>
            <h3 className="text-xl font-bold text-white mb-1">No Batches Found</h3>
            <p className="text-stone-500 text-sm mb-4">
              Try adjusting your search or switch to Latest Batches.
            </p>
            <button
              type="button"
              onClick={() => handleSwitchTab('new')}
              className="bg-themeYellow hover:bg-yellow-400 text-black px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors btn-click-effect"
            >
              <LayoutGrid className="w-3.5 h-3.5" /> View All Batches
            </button>
          </div>
        )}
      </main>
    </>
  );
}
