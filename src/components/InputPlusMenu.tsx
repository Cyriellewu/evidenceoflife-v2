import type React from 'react';
import { useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ComposerOptionRow, type ComposerOption } from '@/components/composer/ComposerOptions';
import { useLanguage } from '@/hooks/useLanguage';

// Auto-tag detection keywords
const AUTO_TAG_RULES: { keywords: string[]; tag: string; unless?: RegExp; /** whole words only ("pho", not "phone" / "photo") */ exact?: string[] }[] = [
  { keywords: ['gym', 'workout', 'exercise', '健身', '运动', '锻炼', '跑步'], tag: '🏋️ Gym' },
  { keywords: ['study', 'learn', '学习', '看书', '读书', '复习'], tag: '📚 Study' },
  {
    keywords: [
      'cook', 'dinner', 'lunch', 'breakfast', 'brunch', 'dine', 'restaurant', 'meal', 'noodle', 'ramen', 'sushi',
      'pizza', 'burger', 'taco', 'burrito', 'dumpling', 'hotpot', 'hot pot', 'barbecue', 'takeout', 'sandwich',
      '做饭', '吃饭', '晚餐', '午餐', '早餐', '早饭', '午饭', '晚饭', '夜宵', '吃了', '吃的', '好吃', '餐厅', '饭店', '外卖',
      '火锅', '烧烤', '拉面', '面条', '牛肉面', '米粉', '米线', '河粉', '越南粉', '寿司', '饺子', '披萨', '汉堡',
    ],
    exact: ['pho', 'eat', 'ate', 'eating', 'bbq', 'food', 'curry', 'salad', 'steak', 'soup', 'rice'],
    tag: '🍳 Dine',
  },
  { keywords: ['coffee', 'café', 'cafe', '咖啡'], tag: '☕ Coffee' },
  { keywords: ['walk', 'hike', '散步', '徒步'], tag: '🚶 Walk' },
  { keywords: ['clean', 'laundry', '打扫', '洗衣', '清洁', '床单'], tag: '🧹 Clean' },
  { keywords: ['shop', 'grocery', 'buy', '购物', '买', '超市'], tag: '🛒 Shop' },
  { keywords: ['meeting', 'interview', '开会', '面试', '会议'], tag: '💼 Work' },
  { keywords: ['code', 'program', '编程', '写代码', '开发'], tag: '💻 Code' },
  { keywords: ['paint', 'draw', 'art', '画画', '绘画', '艺术'], tag: '🎨 Art' },
  // "Called a shuttle / an uber" is a ride, not a phone call.
  { keywords: ['call', 'phone', 'facetime', '打电话', '电话'], tag: '📞 Call', unless: /\b(shuttle|uber|lyft|taxi|cab|car|ride|bus)\b|叫车|打车/ },
  { keywords: ['toothbrush', 'filter', '牙刷', '滤芯', '更换'], tag: '🔄 Replace' },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** English keywords match at the start of a word, so "walk" still finds
 *  "walking" but "art" no longer matches "start" and "shop" not "workshop".
 *  Chinese has no word spaces, so it matches anywhere. */
function hasKeyword(lower: string, kw: string): boolean {
  if (/^[a-zà-ÿ]/.test(kw)) return new RegExp(`(?<![a-zà-ÿ])${escapeRe(kw)}`).test(lower);
  return lower.includes(kw);
}

function hasWholeWord(lower: string, kw: string): boolean {
  return new RegExp(`(?<![a-zà-ÿ])${escapeRe(kw)}(?![a-zà-ÿ])`).test(lower);
}

export function detectAutoTags(text: string): string[] {
  const lower = text.toLowerCase();
  const detected: string[] = [];
  AUTO_TAG_RULES.forEach(rule => {
    if (rule.unless?.test(lower)) return;
    if (rule.keywords.some(kw => hasKeyword(lower, kw)) || rule.exact?.some(kw => hasWholeWord(lower, kw))) {
      detected.push(rule.tag);
    }
  });
  return detected;
}

interface ReminderConfig {
  enabled: boolean;
  intervalDays: number;
}

const REMINDER_PRESETS = [
  { label: '7天', days: 7 },
  { label: '14天', days: 14 },
  { label: '30天', days: 30 },
  { label: '60天', days: 60 },
  { label: '90天', days: 90 },
];

interface RecapOptionRowProps {
  /** Photo → the host's file picker. */
  onPhotoClick: () => void;
  photoCount?: number;
  /** Place → the host's place picker. */
  onPlaceClick: () => void;
  placeName?: string;
  /** Link → an inline URL field; resolves true once the preview was added. */
  onAddLink: (url: string) => Promise<boolean> | boolean;
  linkCount?: number;
  reminderConfig: ReminderConfig;
  onReminderChange: (config: ReminderConfig) => void;
  /** Close the row (after a pick, or from an inline field). */
  onClose: () => void;
}

/**
 * Recap's "+" row: Photo, Link, Reminder, Place as ink icons in one line above
 * the composer. Photo and Place hand off to the host's pickers; Link and
 * Reminder open a small inline field in the row's own place (no sheet).
 */
export function RecapOptionRow({
  onPhotoClick, photoCount = 0,
  onPlaceClick, placeName,
  onAddLink, linkCount = 0,
  reminderConfig, onReminderChange,
  onClose,
}: RecapOptionRowProps) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const [panel, setPanel] = useState<'main' | 'link' | 'reminder'>('main');
  const [linkUrl, setLinkUrl] = useState('');
  const [addingLink, setAddingLink] = useState(false);

  const options: ComposerOption[] = [
    { id: 'photo', label: zh ? '照片' : 'Photo', badge: photoCount > 0 ? String(photoCount) : undefined, active: photoCount > 0, onSelect: () => { onPhotoClick(); onClose(); } },
    { id: 'link', label: zh ? '链接' : 'Link', badge: linkCount > 0 ? String(linkCount) : undefined, active: linkCount > 0, onSelect: () => setPanel('link') },
    { id: 'reminder', label: zh ? '提醒' : 'Reminder', badge: reminderConfig.enabled ? `${reminderConfig.intervalDays}${zh ? '天' : 'd'}` : undefined, active: reminderConfig.enabled, onSelect: () => setPanel('reminder') },
    { id: 'place', label: zh ? '位置' : 'Place', active: !!placeName, onSelect: () => { onPlaceClick(); onClose(); } },
  ];

  const back = (
    <button type="button" onClick={() => setPanel('main')} aria-label={zh ? '返回' : 'Back'} className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
      <X size={15} />
    </button>
  );

  const submitLink = async () => {
    const nextUrl = linkUrl.trim();
    if (!nextUrl || addingLink) return;
    setAddingLink(true);
    try {
      if (await onAddLink(nextUrl)) { setLinkUrl(''); setPanel('main'); onClose(); }
    } finally {
      setAddingLink(false);
    }
  };

  let panelNode: React.ReactNode;
  if (panel === 'link') {
    panelNode = (
      <div className="flex items-center gap-1 py-1">
        {back}
        <input
          type="url"
          autoFocus
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submitLink(); } }}
          placeholder="https://..."
          aria-label={zh ? '链接' : 'Link'}
          className="min-w-0 flex-1 border-b border-border bg-transparent px-1 py-2 font-serif text-body focus:border-primary focus:outline-none"
        />
        <button
          type="button"
          disabled={!linkUrl.trim() || addingLink}
          onClick={() => { void submitLink(); }}
          className={cn('min-h-11 px-3 font-handwriting text-subhead transition-colors', !linkUrl.trim() || addingLink ? 'text-muted-foreground' : 'text-primary')}
        >
          {addingLink ? (zh ? '识别中…' : 'Loading…') : (zh ? '添加' : 'Attach')}
        </button>
      </div>
    );
  } else if (panel === 'reminder') {
    panelNode = (
      <div className="flex items-center gap-1 py-1">
        {back}
        <div className="flex flex-wrap items-center gap-x-1">
          <span className="px-1.5 font-handwriting text-subhead text-muted-foreground">{zh ? '提醒我' : 'Remind me in'}</span>
          {[7, 14, 30, 60, 90].map((days) => {
            const on = reminderConfig.enabled && reminderConfig.intervalDays === days;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={on}
                onClick={() => { onReminderChange(on ? { enabled: false, intervalDays: 30 } : { enabled: true, intervalDays: days }); setPanel('main'); onClose(); }}
                className={cn('min-h-11 px-2 font-handwriting text-subhead transition-colors', on ? 'text-primary underline decoration-primary/60 underline-offset-4' : 'text-foreground/80 hover:text-foreground')}
              >
                {days}{zh ? '天' : 'd'}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return <ComposerOptionRow options={options} panel={panelNode} label={zh ? '添加到这条记录' : 'Add to this entry'} />;
}
