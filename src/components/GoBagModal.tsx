import React, { useMemo, useState } from 'react';
import {
  Backpack,
  Check,
  ClipboardCopy,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { HapticPattern } from '../utils/haptics';

export type GoBagCategory = 'power' | 'rover' | 'tools' | 'preflight';

export interface GoBagItem {
  id: string;
  label: string;
  note?: string;
  category: GoBagCategory;
  qty: number;
  essential: boolean;
  checked: boolean;
}

const STORAGE_KEY = 'mosaico_gobag_v1';

export const CATEGORY_LABELS: Record<GoBagCategory, string> = {
  power: 'Power',
  rover: 'Rover',
  tools: 'Tools',
  preflight: 'Pre-Flight',
};

export const DEFAULT_GOBAG_ITEMS: GoBagItem[] = [
  {
    id: 'gb-batt-pack',
    label: '4×AA / 2S Li-Ion Battery Pack (Charged)',
    note: 'Plus 1 spare pack for field runtime',
    category: 'power',
    qty: 2,
    essential: true,
    checked: false,
  },
  {
    id: 'gb-usb-cable',
    label: 'USB-B / Type-C Data & Flash Cable',
    note: 'For USB Web Serial & STK500v1 upload',
    category: 'power',
    qty: 1,
    essential: true,
    checked: false,
  },
  {
    id: 'gb-power-bank',
    label: 'Portable USB Power Bank',
    note: 'Keeps phone/tablet topped up outdoors',
    category: 'power',
    qty: 1,
    essential: false,
    checked: false,
  },
  {
    id: 'gb-mcore-rover',
    label: 'Makeblock mCore Rover Chassis',
    note: 'Check wheel grub screws & caster',
    category: 'rover',
    qty: 1,
    essential: true,
    checked: false,
  },
  {
    id: 'gb-ble-module',
    label: 'BLE / 2.4G Wireless Module & RJ25 Leads',
    note: 'Ultrasonic, DHT11 & 7-seg cables',
    category: 'rover',
    qty: 1,
    essential: true,
    checked: false,
  },
  {
    id: 'gb-phone-mount',
    label: 'Phone Stand or Field Grip Mount',
    note: 'Optional hands-free telemetry view',
    category: 'rover',
    qty: 1,
    essential: false,
    checked: false,
  },
  {
    id: 'gb-hex-driver',
    label: '2.5mm Hex Driver & Micro Screwdriver',
    note: 'mCore frame & motor bracket hardware',
    category: 'tools',
    qty: 1,
    essential: true,
    checked: false,
  },
  {
    id: 'gb-spares',
    label: 'Spare M4 Screws, Nuts & Zip Ties',
    note: 'Quick field chassis repairs',
    category: 'tools',
    qty: 1,
    essential: false,
    checked: false,
  },
  {
    id: 'gb-tape',
    label: 'Electrical Tape & Microfiber Cloth',
    note: 'Sensor lens wipe & cable strain relief',
    category: 'tools',
    qty: 1,
    essential: false,
    checked: false,
  },
  {
    id: 'gb-offline-hex',
    label: 'Verify Offline App Cached & .hex Backup',
    note: 'Ready without internet in the field',
    category: 'preflight',
    qty: 1,
    essential: true,
    checked: false,
  },
  {
    id: 'gb-estop-test',
    label: 'Test E-STOP, Steering & Obstacle Guard',
    note: 'Verify <15 cm stop & L/R motor balance',
    category: 'preflight',
    qty: 1,
    essential: true,
    checked: false,
  },
];

export function loadGoBagItems(): GoBagItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GOBAG_ITEMS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_GOBAG_ITEMS;
    return parsed
      .filter((item): item is GoBagItem => {
        if (!item || typeof item !== 'object') return false;
        const r = item as Record<string, unknown>;
        return (
          typeof r.id === 'string' &&
          typeof r.label === 'string' &&
          typeof r.category === 'string' &&
          typeof r.checked === 'boolean'
        );
      })
      .map((item) => ({
        ...item,
        qty: typeof item.qty === 'number' && item.qty >= 1 ? Math.min(99, Math.round(item.qty)) : 1,
        essential: Boolean(item.essential),
        category: (['power', 'rover', 'tools', 'preflight'].includes(item.category)
          ? item.category
          : 'tools') as GoBagCategory,
      }));
  } catch {
    return DEFAULT_GOBAG_ITEMS;
  }
}

export function saveGoBagItems(items: GoBagItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

type FilterTab = 'all' | GoBagCategory | 'remaining';

interface GoBagModalProps {
  open: boolean;
  items: GoBagItem[];
  isConnected: boolean;
  isOnline: boolean;
  offlineReady: boolean;
  voltage: number | null;
  onChangeItems: React.Dispatch<React.SetStateAction<GoBagItem[]>>;
  onClose: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const GoBagModal: React.FC<GoBagModalProps> = ({
  open,
  items,
  isConnected,
  isOnline,
  offlineReady,
  voltage,
  onChangeItems,
  onClose,
  onHaptic,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<GoBagCategory>('rover');
  const [newEssential, setNewEssential] = useState(false);
  const [copied, setCopied] = useState(false);

  const stats = useMemo(() => {
    const total = items.length;
    const packed = items.filter((i) => i.checked).length;
    const essentialRemaining = items.filter((i) => i.essential && !i.checked).length;
    const pct = total > 0 ? Math.round((packed / total) * 100) : 0;
    return { total, packed, essentialRemaining, pct };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'remaining' && item.checked) return false;
      if (filter !== 'all' && filter !== 'remaining' && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        (item.note?.toLowerCase().includes(q) ?? false) ||
        CATEGORY_LABELS[item.category].toLowerCase().includes(q)
      );
    });
  }, [filter, items, search]);

  if (!open) return null;

  const toggleChecked = (id: string) => {
    onHaptic('tap');
    onChangeItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    );
  };

  const toggleEssential = (id: string) => {
    onHaptic('tick');
    onChangeItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, essential: !item.essential } : item)),
    );
  };

  const stepQty = (id: string, delta: -1 | 1) => {
    onHaptic('tick');
    onChangeItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, qty: Math.max(1, Math.min(99, item.qty + delta)) }
          : item,
      ),
    );
  };

  const removeItem = (id: string) => {
    onHaptic('tap');
    onChangeItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    onHaptic('detent');
    const created: GoBagItem = {
      id: `gb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      category: newCategory,
      qty: 1,
      essential: newEssential,
      checked: false,
    };
    onChangeItems((prev) => [created, ...prev]);
    setNewLabel('');
    setNewEssential(false);
    if (filter !== 'all' && filter !== 'remaining' && filter !== newCategory) {
      setFilter('all');
    }
  };

  const handleUncheckAll = () => {
    onHaptic('heavy');
    onChangeItems((prev) => prev.map((item) => ({ ...item, checked: false })));
  };

  const handleRestoreDefaults = () => {
    onHaptic('heavy');
    onChangeItems((prev) => {
      const existingIds = new Set(prev.map((i) => i.id));
      const missingDefaults = DEFAULT_GOBAG_ITEMS.filter((d) => !existingIds.has(d.id));
      if (missingDefaults.length > 0) {
        return [...prev, ...missingDefaults];
      }
      return DEFAULT_GOBAG_ITEMS;
    });
  };

  const handleCopyChecklist = async () => {
    onHaptic('detent');
    const lines = [
      `MOSAICO ROVER GO-BAG (${stats.packed}/${stats.total} packed · ${stats.pct}%)`,
      ...items.map(
        (i) =>
          `${i.checked ? '[x]' : '[ ]'} ${i.label}${i.qty > 1 ? ` ×${i.qty}` : ''}${i.essential ? ' *Essential' : ''} (${CATEGORY_LABELS[i.category]})`,
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked fallback ignored
    }
  };

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={() => {
        onHaptic('tick');
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Interactive Go-Bag Checklist"
        className="modal-panel-in w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-md bg-[var(--bg-panel)] border-t sm:border border-[var(--border-strong)] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <Backpack className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                Field Go-Bag Checklist
              </h2>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] truncate tabular-nums">
                {stats.packed} of {stats.total} packed ·{' '}
                {stats.essentialRemaining > 0
                  ? `${stats.essentialRemaining} essential left`
                  : 'All essentials ready'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            aria-label="Close Go-Bag checklist"
            className="min-h-[38px] min-w-[38px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Readiness Progress & Hardware Context */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] space-y-2">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
            <span className="text-[var(--ink-primary)] font-semibold">
              Pack Readiness · {stats.pct}%
            </span>
            <span className="text-[var(--ink-muted)] truncate">
              {offlineReady ? 'Offline Cached' : isOnline ? 'Online' : 'Offline'} ·{' '}
              {isConnected
                ? voltage !== null
                  ? `Linked (${voltage.toFixed(2)}V)`
                  : 'Rover Linked'
                : 'Rover Standby'}
            </span>
          </div>

          <div className="h-2 w-full rounded-xs bg-[var(--bg-control)] border border-[var(--border-subtle)] overflow-hidden">
            <div
              style={{
                width: `${stats.pct}%`,
                backgroundColor:
                  stats.pct === 100
                    ? 'var(--accent)'
                    : stats.essentialRemaining > 0
                      ? 'var(--accent)'
                      : 'var(--accent)',
              }}
              className="h-full transition-[width] duration-300 ease-out"
            />
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar touch-pan-x pt-0.5">
            {(
              [
                { id: 'all', label: `All (${items.length})` },
                { id: 'remaining', label: `Left (${stats.total - stats.packed})` },
                { id: 'power', label: 'Power' },
                { id: 'rover', label: 'Rover' },
                { id: 'tools', label: 'Tools' },
                { id: 'preflight', label: 'Pre-Flight' },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onHaptic('tick');
                    setFilter(tab.id);
                  }}
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] transition-colors whitespace-nowrap shrink-0 tabular-nums',
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-panel)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Add Custom Item & Search */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] space-y-2">
          <form onSubmit={handleAddItem} className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Add gear item (e.g. Spare ultrasonic, multimeter)..."
              aria-label="New Go-Bag item"
              className="flex-1 min-w-[160px] min-h-[38px] px-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as GoBagCategory)}
                aria-label="Item category"
                className="min-h-[38px] px-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)]"
              >
                {(Object.keys(CATEGORY_LABELS) as GoBagCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  onHaptic('tick');
                  setNewEssential((v) => !v);
                }}
                title="Mark as essential item"
                aria-label="Toggle essential flag"
                className={[
                  'min-h-[38px] min-w-[38px] px-2 rounded border flex items-center justify-center transition-colors shrink-0',
                  newEssential
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--bg-control)] text-[var(--ink-muted)] border-[var(--border-subtle)]',
                ].join(' ')}
              >
                <Star className={`w-3.5 h-3.5 ${newEssential ? 'fill-current' : ''}`} />
              </button>

              <button
                type="submit"
                disabled={!newLabel.trim()}
                className="flex-1 sm:flex-initial min-h-[38px] px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          {items.length > 5 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search checklist..."
                aria-label="Search Go-Bag items"
                className="w-full min-h-[32px] pl-8 pr-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}
        </div>

        {/* Scrollable Checklist Rows */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-1.5">
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-[var(--ink-muted)]">
              {filter === 'remaining' && stats.total > 0
                ? 'Everything in your Go-Bag is packed.'
                : 'No checklist items match this filter.'}
            </div>
          ) : (
            filteredItems.map((item) => (
              <div
                key={item.id}
                className={[
                  'rounded-md border px-2.5 py-2 flex items-center justify-between gap-2 transition-[background-color,border-color,opacity] duration-200',
                  item.checked
                    ? 'bg-[var(--bg-inset)]/60 border-[var(--border-subtle)] opacity-75'
                    : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]',
                ].join(' ')}
              >
                {/* Tap-to-check main hit area */}
                <button
                  type="button"
                  onClick={() => toggleChecked(item.id)}
                  className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2.5 text-left"
                >
                  <span
                    className={[
                      'w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors duration-150',
                      item.checked
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                        : 'bg-[var(--bg-panel)] border-[var(--border-strong)] text-transparent',
                    ].join(' ')}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div
                      className={[
                        'text-xs font-medium leading-snug break-words transition-colors',
                        item.checked
                          ? 'line-through text-[var(--ink-muted)]'
                          : 'text-[var(--ink-primary)]',
                      ].join(' ')}
                    >
                      {item.label}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)] flex items-center gap-1.5 truncate">
                      <span>{CATEGORY_LABELS[item.category]}</span>
                      {item.essential && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--accent)]">Essential</span>
                        </>
                      )}
                      {item.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.note}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                {/* Quantity + Star + Delete controls */}
                <div className="flex items-center gap-1 shrink-0">
                  <div className="flex items-center bg-[var(--bg-control)] border border-[var(--border-subtle)] rounded overflow-hidden">
                    <button
                      type="button"
                      onClick={() => stepQty(item.id, -1)}
                      aria-label={`Decrease ${item.label} quantity`}
                      className="min-h-[34px] min-w-[28px] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-1 font-mono text-[11px] text-[var(--ink-primary)] tabular-nums min-w-[22px] text-center">
                      ×{item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepQty(item.id, 1)}
                      aria-label={`Increase ${item.label} quantity`}
                      className="min-h-[34px] min-w-[28px] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleEssential(item.id)}
                    aria-label={item.essential ? 'Unmark essential' : 'Mark essential'}
                    className={[
                      'min-h-[34px] min-w-[34px] rounded border flex items-center justify-center transition-colors',
                      item.essential
                        ? 'bg-[var(--bg-control)] border-[var(--accent)]/60 text-[var(--accent)]'
                        : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--ink-muted)]',
                    ].join(' ')}
                  >
                    <Star className={`w-3.5 h-3.5 ${item.essential ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.label}`}
                    className="min-h-[34px] min-w-[34px] rounded border bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--alert)] flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Batch Actions */}
        <div className="shrink-0 px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={stats.packed === 0}
              onClick={handleUncheckAll}
              className="min-h-[36px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] disabled:opacity-40 whitespace-nowrap"
            >
              Uncheck All
            </button>
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="min-h-[36px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)] flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore Kit</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyChecklist()}
            className="min-h-[36px] px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied List' : 'Copy Checklist'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
