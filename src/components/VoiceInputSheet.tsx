import { cleanFillerWords } from '@/lib/fillerWords';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { Mic, Square, X, Loader2, ArrowRight, ChevronDown, ChevronUp, Check, Calendar, Repeat, Clock, MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { cn, isImeEnter } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { useLanguage } from '@/hooks/useLanguage';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useAuth } from '@/hooks/useAuth';
import { showUndoToast } from '@/lib/undoToast';
import { mapAssistantItem, type SmartInputResult } from '@/lib/assistantActions';
import { parseVoicePlan, planHasSignal, looksLikeQuestionOrEdit, withDuration, withEnd } from '@/lib/voicePlan';
import { InkWaveform } from '@/components/InkWaveform';
import type { AddTodoOptions } from '@/hooks/useTodos';
import { formatClockTime, formatShortDate } from '@/lib/timeFormat';
import { detailWithPlace, itemsFromSmartInput, resolveSpokenPlace, shouldAskServerFirst, type ResolvedPlace } from '@/lib/voiceSmartSplit';
import { readCachedGeoCoords, type GeoCoords } from '@/lib/geoCoords';
import { LocationPopover } from '@/components/LocationPopover';
import { readDictationLang, saveDictationLang, type DictationLang } from '@/lib/dictationLang';
import { autocorrectTitle } from '@/lib/titleAutocorrect';

type Created = { kind: 'moment' | 'todo' | 'due'; id: string; itemId: string };
type MaybeId = { id: string } | string | null | undefined | void;

interface ParsedItem {
  id: string;
  result: SmartInputResult;
  editedTitle: string;
  editedOriginal?: string;
  confirmed: boolean;
  /** The spoken place found by place search; a recap is then saved with it. */
  place?: ResolvedPlace | null;
  placeLoading?: boolean;
}

interface ConversationEntry {
  userText: string;
  result?: SmartInputResult;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  userText?: string;
  item?: ParsedItem;
  queryAnswer?: string;
}

interface SimpleSpeechRecognitionAlternative {
  transcript: string;
}

interface SimpleSpeechRecognitionResult {
  isFinal: boolean;
  0: SimpleSpeechRecognitionAlternative;
}

interface SimpleSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<SimpleSpeechRecognitionResult>;
}

interface SimpleSpeechRecognitionErrorEvent {
  error?: string;
}

interface SimpleSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SimpleSpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onerror: ((event: SimpleSpeechRecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SimpleSpeechRecognition;
type SpeechCapableWindow = Window & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};


export interface VoiceInputSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddMoment: (data: {
    text?: string;
    emoji?: string;
    photos: string[];
    links?: import('@/types').MomentLinkPreview[];
    tags?: string[];
    location?: ResolvedPlace;
    timer_started_at?: string | null;
    timer_ended_at?: string | null;
    timer_seconds?: number | null;
  }) => MaybeId | Promise<MaybeId>;
  onAddTodo: (title: string, timeSegment: string, options?: AddTodoOptions) => MaybeId | Promise<MaybeId>;
  onAddDue?: (title: string, dueDate?: string, isHabit?: boolean) => MaybeId | Promise<MaybeId>;
  /** Used only by Undo, to remove what Confirm just created. */
  onDeleteMoment?: (id: string) => void | Promise<void>;
  onDeleteTodo?: (id: string) => void | Promise<void>;
  onDeleteDue?: (id: string) => void | Promise<void>;
  selectedDate: string;
  todayEvents?: { time: string; title: string; duration?: string }[];
  /** Words already dictated in a composer: sort these instead of listening again. */
  seedText?: string | null;
  /** Recent task titles and tags: helps smart-input spell mixed zh/en words ("多站" → DoorDash). */
  vocabulary?: string[];
  /** Where to search a spoken place when there is no fresh GPS fix (e.g. the last located moment). */
  placeBias?: GeoCoords | null;
}

export function VoiceInputSheet({ open, onOpenChange, onAddMoment, onAddTodo, onAddDue, onDeleteMoment, onDeleteTodo, onDeleteDue, selectedDate, todayEvents, seedText, vocabulary, placeBias }: VoiceInputSheetProps) {
  const { t, lang } = useLanguage();
  const { isDemo } = useAuth();
  const inFlightRef = useRef<Set<string>>(new Set());
  const [isListening, setIsListening] = useState(false);
  /** Bumps on every speech event so the ink waveform lifts while the person talks. */
  const [speechPulse, setSpeechPulse] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showOriginalId, setShowOriginalId] = useState<string | null>(null);
  // Which recap item is choosing a place (search sheet shown inside the drawer).
  const [placePickerId, setPlacePickerId] = useState<string | null>(null);
  const recognitionRef = useRef<SimpleSpeechRecognition | null>(null);
  /** Listening language: the same saved choice as the composer's 中文 / English toggle. */
  const [dictLang, setDictLang] = useState<DictationLang>(() => readDictationLang(lang === 'zh' ? 'zh-CN' : 'en-US'));
  const dictLangRef = useRef(dictLang);
  const scrollRef = useRef<HTMLDivElement>(null);
  const accumulatedRef = useRef('');
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startListeningRef = useRef<() => void>(() => {});
  /** Detach handlers and abort the current recognizer so a late onend/onerror from it can't touch the next session. */
  const releaseRecognition = () => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onend = null;
    rec.onerror = null;
    try { rec.abort(); } catch { /* already stopped */ }
  };
  const classifyRef = useRef<(text: string) => void>(() => {});
  /** The public demo is pinned to one day (noon), so "two hours ago" is measured from that, not the real clock. */
  const clockNow = useCallback(
    () => (isDemo ? new Date(`${selectedDate}T12:00:00`).getTime() : Date.now()),
    [isDemo, selectedDate],
  );
  const conversationHistoryRef = useRef<ConversationEntry[]>([]);
  const isSupported = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;

  // Auto-start listening when sheet opens
  useEffect(() => {
    if (open) {
      setChatMessages([]);
      setInterimText('');
      accumulatedRef.current = '';
      conversationHistoryRef.current = [];
      // Opened with words from the composer's mic: sort them right away.
      // Otherwise start listening, as before.
      if (seedText) setTimeout(() => classifyRef.current(seedText), 0);
      else setTimeout(() => startListeningRef.current(), 100);
    } else {
      releaseRecognition();
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      setIsListening(false);
      setInterimText('');
      accumulatedRef.current = '';
    }
    return () => {
      releaseRecognition();
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    };
  }, [open, seedText]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [chatMessages, loading, interimText]);

  const allItems = useMemo(() => chatMessages.filter(m => m.item).map(m => m.item!), [chatMessages]);
  const unconfirmedCount = allItems.filter(i => !i.confirmed).length;

  const updateItem = useCallback((itemId: string, updater: (item: ParsedItem) => ParsedItem) => {
    setChatMessages(prev => prev.map(m => {
      if (m.item?.id === itemId) return { ...m, item: updater(m.item) };
      return m;
    }));
  }, []);

  /** Look up spoken places for recap items in the background; the card shows what was found. */
  const resolvePlaces = useCallback((items: ParsedItem[]) => {
    if (isDemo) return;
    const bias = readCachedGeoCoords() ?? placeBias ?? null;
    for (const item of items) {
      const name = item.result.place_name;
      if (!name || item.result.type !== 'recap') continue;
      void resolveSpokenPlace(name, bias).then(place => {
        updateItem(item.id, i => ({ ...i, place, placeLoading: false }));
      });
    }
  }, [isDemo, placeBias, updateItem]);

  const classify = useCallback(async (text: string) => {
    if (!text.trim()) return;
    const userText = text.trim();
    const userMsgId = crypto.randomUUID();
    setChatMessages(prev => [...prev, { id: userMsgId, role: 'user', userText }]);
    setLoading(true);
    const showItems = (results: SmartInputResult[]) => {
      const items: ParsedItem[] = results.map(r => ({
        id: crypto.randomUUID(),
        result: r,
        editedTitle: r.title,
        editedOriginal: r.original_text,
        confirmed: false,
        placeLoading: !isDemo && !!r.place_name && r.type === 'recap',
      }));
      setChatMessages(prev => [...prev, ...items.map(item => ({ id: crypto.randomUUID(), role: 'assistant' as const, item }))]);
      conversationHistoryRef.current.push({ userText, result: results[0] });
      resolvePlaces(items);
    };
    // Speak-your-plan: a long or multi-clause passage ("明天上午去 NYSC 健身，下午…")
    // goes to smart-input first, which splits it into items with details and
    // places. Short items with a time ("meeting at 4pm") are parsed here, on the
    // device. The public demo has no backend, so it always parses locally; the
    // local parse is also the fallback when the server fails.
    // On-device spelling fix for brand words ("linkedinin" -> LinkedIn); smart-input does its own.
    const local = parseVoicePlan(userText, { now: clockNow(), selectedDate })
      .map(r => ({ ...r, title: autocorrectTitle(r.title, vocabulary) }));
    const localUsable = local.length > 0 && (isDemo || (!looksLikeQuestionOrEdit(userText) && planHasSignal(local)));
    const serverFirst = shouldAskServerFirst(userText, isDemo);
    try {
      if (localUsable && !serverFirst) { showItems(local); return; }
      if (isDemo) return; // nothing parseable (no words), and the demo has no backend
      const { data, error } = await supabase.functions.invoke('smart-input', {
        body: {
          text: userText,
          currentDate: selectedDate,
          currentTime: format(new Date(), 'HH:mm'),
          conversationHistory: conversationHistoryRef.current.slice(-6),
          todayEvents: todayEvents || [],
          vocabulary: (vocabulary || []).slice(0, 60),
        },
      });
      if (error) throw error;
      if (data?.error) {
        if (localUsable) { showItems(local); return; }
        toast.error(data.error); setLoading(false); return;
      }

      const action = data?._action || 'classify';
      const assistantMsgId = crypto.randomUUID();

      if (action === 'query') {
        setChatMessages(prev => [...prev, { id: assistantMsgId, role: 'assistant', queryAnswer: data.answer }]);
        conversationHistoryRef.current.push({ userText });
      } else if (action === 'modify') {
        const target = data.target;
        const updates = data.updates || {};
        setChatMessages(prev => {
          const unconfirmedItems = prev.filter(m => m.item && !m.item.confirmed);
          if (unconfirmedItems.length === 0) return prev;
          let targetMsg: ChatMessage | undefined;
          if (target === 'last') targetMsg = unconfirmedItems[unconfirmedItems.length - 1];
          else if (data.target_title) targetMsg = unconfirmedItems.find(m => m.item!.editedTitle.includes(data.target_title) || m.item!.result.title.includes(data.target_title));
          if (!targetMsg) targetMsg = unconfirmedItems[unconfirmedItems.length - 1];
          return prev.map(m => {
            if (m.id !== targetMsg!.id || !m.item) return m;
            const updatedResult = { ...m.item.result };
            if (updates.title) updatedResult.title = updates.title;
            if (updates.start_time) updatedResult.start_time = updates.start_time;
            if (updates.end_time) updatedResult.end_time = updates.end_time;
            if (updates.duration_minutes) updatedResult.duration_minutes = updates.duration_minutes;
            if (updates.tags) updatedResult.tags = updates.tags;
            return { ...m, item: { ...m.item, result: updatedResult, editedTitle: updates.title || m.item.editedTitle } };
          });
        });
        toast.success('已更新 ✨');
        conversationHistoryRef.current.push({ userText });
      } else {
        const { items, multi } = itemsFromSmartInput(data, selectedDate);
        // An older smart-input answers with one item; when the local parser
        // split the passage into several, its split is the better one.
        if (items.length === 0 || (!multi && localUsable && local.length > 1)) {
          if (localUsable) { showItems(local); return; }
          if (items.length === 0) throw new Error('empty smart-input result');
        }
        if (items.length === 1 && !items[0].details) {
          // single item: keep the whole utterance as its detail, as before
          const r = items[0];
          if (!r.original_text) r.original_text = userText;
          r.original_text = cleanFillerWords(r.original_text);
        }
        showItems(items);
      }
    } catch (e) {
      console.error('Smart input error:', e);
      if (localUsable) { showItems(local); return; }
      // Fallback: create as Plan item instead of failing
      const fallbackResult: SmartInputResult = {
        type: 'plan',
        title: autocorrectTitle(userText, vocabulary),
        original_text: userText,
        tags: [],
        time_segment: 'anytime',
      };
      showItems([fallbackResult]);
      toast('已自动归入 Plan', { description: '可手动切换类型' });
    } finally {
      setLoading(false);
    }
  }, [selectedDate, todayEvents, isDemo, clockNow, vocabulary, resolvePlaces]);

  useEffect(() => { classifyRef.current = (text: string) => { void classify(text); }; }, [classify]);

  const stopListening = useCallback(() => {
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    releaseRecognition();
    setIsListening(false);
    setInterimText('');
    const text = accumulatedRef.current;
    if (text.trim()) {
      classify(text);
      accumulatedRef.current = '';
    }
  }, [classify]);

  const startListeningInternal = useCallback(() => {
    if (!isSupported) { toast.error('你的浏览器不支持语音识别'); return; }
    const speechWindow = window as SpeechCapableWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('你的浏览器不支持语音识别');
      return;
    }
    // A fresh instance per start (Safari can't restart an ended one); drop any previous one first.
    releaseRecognition();
    const recognition = new SpeechRecognition();
    const live = () => recognitionRef.current === recognition;
    recognition.lang = dictLangRef.current;
    recognition.continuous = true;
    recognition.interimResults = true;
    accumulatedRef.current = '';

    recognition.onspeechstart = () => { if (live()) setSpeechPulse((n) => n + 1); };
    recognition.onresult = (event: SimpleSpeechRecognitionEvent) => {
      if (!live()) return;
      setSpeechPulse((n) => n + 1);
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          let processed = t;
          if (!/[。！？，、；：""''（）《》.!?,]$/.test(processed)) processed += '。';
          finalText += processed;
        } else {
          interim += t;
        }
      }
      if (finalText) {
        accumulatedRef.current += finalText;
        setInterimText('');
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = setTimeout(() => { stopListening(); }, 5000);
      }
      if (interim) {
        setInterimText(accumulatedRef.current + interim);
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = setTimeout(() => { stopListening(); }, 5000);
      }
    };

    recognition.onend = () => {
      if (!live()) return;
      if (accumulatedRef.current) {
        // Engine ended after a pause mid-dictation: continue with a fresh instance.
        recognitionRef.current = null;
        const text = accumulatedRef.current;
        startListeningRef.current();
        accumulatedRef.current = text;
        return;
      }
      recognitionRef.current = null;
      setIsListening(false);
      setInterimText('');
    };

    recognition.onerror = (e: SimpleSpeechRecognitionErrorEvent) => {
      if (!live()) return;
      if (e.error === 'no-speech' || e.error === 'aborted') return; // onend follows and resets state
      recognitionRef.current = null;
      setIsListening(false);
      setInterimText('');
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast.error('请允许麦克风权限后重试');
      else toast.error('语音识别出错，请再试一次');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      toast.error('语音识别无法启动，请再试一次');
    }
  }, [isSupported, stopListening]);

  useEffect(() => {
    startListeningRef.current = startListeningInternal;
  }, [startListeningInternal]);

  const toggleDictLang = useCallback(() => {
    const next: DictationLang = dictLangRef.current === 'zh-CN' ? 'en-US' : 'zh-CN';
    dictLangRef.current = next;
    setDictLang(next);
    saveDictationLang(next);
    // Mid-dictation: keep what was heard and listen on in the new language.
    if (recognitionRef.current) {
      const heard = accumulatedRef.current;
      startListeningRef.current();
      accumulatedRef.current = heard;
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListening) stopListening();
    else startListeningInternal();
  }, [isListening, startListeningInternal, stopListening]);

  const toggleItemType = useCallback((itemId: string) => {
    updateItem(itemId, item => {
      if (item.confirmed) return item;
      const types: Array<'recap' | 'plan' | 'due'> = ['recap', 'plan', 'due'];
      const currentIdx = types.indexOf(item.result.type);
      return { ...item, result: { ...item.result, type: types[(currentIdx + 1) % types.length] } };
    });
  }, [updateItem]);

  const removeItem = useCallback((messageId: string) => {
    setChatMessages(prev => prev.filter(m => m.id !== messageId));
  }, []);

  const toggleHabit = useCallback((itemId: string) => {
    updateItem(itemId, item => {
      if (item.confirmed) return item;
      return { ...item, result: { ...item.result, is_habit: !item.result.is_habit } };
    });
  }, [updateItem]);

  /** Write one item. Returns what was created (for Undo), null when nothing was written. */
  const commitItem = useCallback(async (item: ParsedItem): Promise<Created | null> => {
    const title = item.editedTitle || item.result.title;
    const orig = cleanFillerWords(item.editedOriginal || item.result.original_text || '');
    const shouldIncludeDetail = orig.length > title.length * 1.3 && orig.length - title.length > 10;
    // Only a Recap moment has location fields; otherwise the spoken place stays in the note.
    const location = item.result.type === 'recap' ? item.place ?? null : null;
    const detail = [detailWithPlace(item.result.details, item.result.place_name, !!location), shouldIncludeDetail ? orig : '']
      .filter(Boolean).join('\n');
    const finalText = detail ? `${title}\n---DETAIL---\n${detail}` : title;
    const toId = (v: MaybeId) => (typeof v === 'string' ? v : v && typeof v === 'object' ? v.id : undefined);

    const action = mapAssistantItem(item.result, { text: finalText, selectedDate, nowMs: clockNow(), location });
    if (action.kind === 'rejected') {
      toast.error(lang === 'zh' ? '这个时间段无法记录（不能是未来的时间）' : "Can't log that time (it can't be in the future)");
      return null;
    }
    if (action.kind === 'moment') {
      const id = toId(await onAddMoment({
        text: action.text, emoji: action.emoji, photos: [], tags: action.tags,
        ...(action.location ? { location: { ...action.location, category: action.location.category ?? 'other' } } : {}),
        ...(action.timer_started_at ? { timer_started_at: action.timer_started_at, timer_ended_at: action.timer_ended_at, timer_seconds: action.timer_seconds } : {}),
      }));
      return id ? { kind: 'moment', id, itemId: item.id } : { kind: 'moment', id: '', itemId: item.id };
    }
    if (action.kind === 'due') {
      if (onAddDue) {
        const id = toId(await onAddDue(action.title, action.dueDate, action.isHabit));
        return { kind: 'due', id: id || '', itemId: item.id };
      }
      const id = toId(await onAddTodo(action.title, item.result.time_segment || 'anytime'));
      if (!id) toast.error(lang === 'zh' ? '添加失败' : 'Could not add that');
      return id ? { kind: 'todo', id, itemId: item.id } : null;
    }
    const id = toId(await onAddTodo(action.title, action.segment, action.options));
    if (!id) toast.error(lang === 'zh' ? '添加失败' : 'Could not add that');
    return id ? { kind: 'todo', id, itemId: item.id } : null;
  }, [selectedDate, lang, onAddMoment, onAddTodo, onAddDue, clockNow]);

  const undoCreated = useCallback(async (created: Created[]) => {
    for (const c of created) {
      if (!c.id) continue;
      if (c.kind === 'moment') await onDeleteMoment?.(c.id);
      else if (c.kind === 'todo') await onDeleteTodo?.(c.id);
      else await onDeleteDue?.(c.id);
    }
    const ids = new Set(created.map(c => c.itemId));
    setChatMessages(prev => prev.map(m => (m.item && ids.has(m.item.id) ? { ...m, item: { ...m.item, confirmed: false } } : m)));
  }, [onDeleteMoment, onDeleteTodo, onDeleteDue]);

  /** Confirm the given items (never called without a user tap), then offer one Undo. */
  const confirmItems = useCallback(async (items: ParsedItem[]) => {
    const todo = items.filter(i => !i.confirmed && !inFlightRef.current.has(i.id));
    if (todo.length === 0) return;
    todo.forEach(i => inFlightRef.current.add(i.id));
    const created: Created[] = [];
    for (const item of todo) {
      try {
        const c = await commitItem(item);
        if (c) {
          created.push(c);
          updateItem(item.id, i => ({ ...i, confirmed: true }));
        }
      } finally {
        inFlightRef.current.delete(item.id);
      }
    }
    if (created.length === 0) return;
    const n = created.length;
    showUndoToast({
      description: lang === 'zh' ? `已添加 ${n} 项` : `Added ${n} ${n === 1 ? 'item' : 'items'}`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => { void undoCreated(created); },
    });
  }, [commitItem, undoCreated, updateItem, lang]);

  const confirmItem = useCallback((itemId: string) => {
    const item = chatMessages.find(m => m.item?.id === itemId)?.item;
    if (item) void confirmItems([item]);
  }, [chatMessages, confirmItems]);

  const confirmAll = useCallback(() => {
    void confirmItems(allItems);
  }, [allItems, confirmItems]);

  const getTypeLabel = (type: string, isHabit?: boolean) => {
    if (type === 'recap') return lang === 'zh' ? '📖 已完成' : '📖 Done';
    if (type === 'due') return isHabit ? '🔄 Habit' : '📌 Due';
    return lang === 'zh' ? '📋 待办' : '📋 To-do';
  };

  const getTypeColor = (type: string) => {
    if (type === 'recap') return 'bg-accent text-accent-foreground';
    if (type === 'due') return 'bg-destructive/15 text-destructive';
    return 'bg-primary/15 text-primary';
  };

  const formatDueDate = (dateStr: string) => {
    try { return `${formatShortDate(parseISO(dateStr), lang)}, ${formatClockTime(parseISO(dateStr))}`; } catch { return dateStr; }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent className="max-h-[80vh]" overlayClassName="bg-black/45">
        <DrawerTitle className="sr-only">语音输入</DrawerTitle>
        <div className="flex flex-col px-4 pb-4 pt-2" style={{ maxHeight: 'calc(80vh - 40px)' }}>
          {/* Header: label + explicit close so the sheet is obviously dismissible */}
          <div className="flex items-center justify-between pb-1.5">
            <span className="text-footnote font-medium text-muted-foreground">{t('chatbot.title') || '语音输入'}</span>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close"
              className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>
          {/* Chat messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-2 min-h-0 max-h-[50vh] pb-2">
            {chatMessages.map(msg => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-sm bg-primary/10 border border-primary/20 text-foreground">
                      {msg.userText}
                    </div>
                  </div>
                );
              }
              if (msg.queryAnswer) {
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="max-w-[95%] rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/5 px-3 py-2.5 text-footnote text-foreground/80 leading-relaxed">
                      {msg.queryAnswer}
                    </div>
                  </div>
                );
              }
              if (msg.item) {
                const item = msg.item;
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className={cn(
                      "max-w-[95%] rounded-2xl rounded-bl-sm border px-3 py-2.5 space-y-1.5 animate-in fade-in duration-200",
                      item.confirmed ? "border-primary/20 bg-primary/5 opacity-60" : "border-border bg-card"
                    )}>
                      {/* Type badge */}
                      <div className="flex items-center gap-2">
                        <button onClick={() => !item.confirmed && toggleItemType(item.id)}
                          className={cn("text-caption font-semibold px-2 py-0.5 rounded-full transition-colors", getTypeColor(item.result.type), !item.confirmed && "cursor-pointer hover:opacity-80")}>
                          {getTypeLabel(item.result.type, item.result.is_habit)}
                        </button>
                        {item.result.emoji && <span className="text-base">{item.result.emoji}</span>}
                        {item.result.type === 'due' && !item.confirmed && (
                          <button onClick={() => toggleHabit(item.id)}
                            className={cn("text-caption2 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 transition-colors",
                              item.result.is_habit ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground hover:bg-primary/10 hover:text-primary")}>
                            <Repeat size={8} />
                            {item.result.is_habit ? t('chatbot.habit') : t('chatbot.oneTime')}
                          </button>
                        )}
                        {item.confirmed && <Check size={12} className="text-primary ml-auto" />}
                        {!item.confirmed && (
                          <button type="button" onClick={() => removeItem(msg.id)}
                            aria-label={lang === 'zh' ? '移除' : 'Remove'}
                            className="ml-auto flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground/60 hover:bg-muted hover:text-foreground">
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      {/* Title */}
                      {editingId === item.id ? (
                        <input value={item.editedTitle}
                          onChange={e => updateItem(item.id, i => ({ ...i, editedTitle: e.target.value }))}
                          onBlur={() => setEditingId(null)} onKeyDown={e => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) setEditingId(null); }}
                          className="text-sm text-foreground font-medium w-full bg-transparent border-b border-primary/30 focus:outline-none py-0.5" autoFocus />
                      ) : (
                        <p className={cn("text-sm text-foreground font-medium", !item.confirmed && "cursor-pointer hover:text-primary/80 transition-colors")}
                          onClick={() => !item.confirmed && setEditingId(item.id)}>
                          {item.editedTitle}
                        </p>
                      )}

                      {/* Spoken specifics and place */}
                      {item.result.details && (
                        <p className="text-footnote leading-snug text-muted-foreground">{item.result.details}</p>
                      )}
                      {item.result.type === 'recap' && !item.confirmed ? (
                        // A recap moment can always get a place: the spoken one once found,
                        // or one chosen here. Tap to change, × to drop.
                        <div className="flex flex-wrap items-center gap-1 text-caption text-muted-foreground">
                          {item.placeLoading ? (
                            <span className="flex items-center gap-1">
                              <Loader2 size={10} className="animate-spin" aria-hidden="true" />
                              <span className="truncate">{item.result.place_name}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              data-testid="voice-item-place"
                              onClick={() => setPlacePickerId(placePickerId === item.id ? null : item.id)}
                              className="flex min-h-6 min-w-0 items-center gap-1 rounded-full hover:text-foreground"
                              title={lang === 'zh' ? '选地点' : 'Choose place'}
                            >
                              <MapPin size={10} aria-hidden="true" className={item.place ? 'text-primary' : undefined} />
                              <span className="truncate">
                                {item.place?.name || item.result.place_name || (lang === 'zh' ? '加地点' : 'Add place')}
                              </span>
                            </button>
                          )}
                          {(item.place || item.result.place_name) && !item.placeLoading && (
                            <button
                              type="button"
                              onClick={() => updateItem(item.id, i => ({ ...i, place: null, result: { ...i.result, place_name: undefined } }))}
                              aria-label={lang === 'zh' ? '去掉地点' : 'Remove place'}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground/60 hover:text-foreground"
                            >
                              <X size={10} />
                            </button>
                          )}
                        </div>
                      ) : item.result.place_name && (
                        <p className="flex items-center gap-1 text-caption text-muted-foreground">
                          {item.placeLoading
                            ? <Loader2 size={10} className="animate-spin" aria-hidden="true" />
                            : <MapPin size={10} aria-hidden="true" className={item.place && item.result.type === 'recap' ? 'text-primary' : undefined} />}
                          <span className="truncate">{item.place && item.result.type === 'recap' ? item.place.name : item.result.place_name}</span>
                        </p>
                      )}
                      {placePickerId === item.id && item.result.type === 'recap' && !item.confirmed && (
                        // Inline, not a portal: the drawer is modal and would block a sheet outside it.
                        <LocationPopover
                          presentation="popover"
                          mapCenter={item.place ?? null}
                          onSelect={(loc) => { updateItem(item.id, i => ({ ...i, place: loc, placeLoading: false })); setPlacePickerId(null); }}
                          onClose={() => setPlacePickerId(null)}
                        />
                      )}

                      {/* Due date */}
                      {item.result.type === 'due' && !item.confirmed && (
                        <div className="flex items-center gap-1.5 text-caption text-muted-foreground">
                          <Calendar size={10} />
                          <input type="datetime-local" value={item.result.due_date || ''}
                            onChange={e => updateItem(item.id, i => ({ ...i, result: { ...i.result, due_date: e.target.value || undefined } }))}
                            className="bg-transparent text-caption text-muted-foreground focus:outline-none border-b border-transparent hover:border-border focus:border-primary w-[160px]" />
                        </div>
                      )}
                      {item.result.type === 'due' && item.confirmed && item.result.due_date && (
                        <div className="flex items-center gap-1.5 text-caption text-muted-foreground">
                          <Calendar size={10} /><span>Due: {formatDueDate(item.result.due_date)}</span>
                        </div>
                      )}

                      {/* Time info */}
                      {!item.confirmed && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {item.result.type === 'plan' && (
                            <select value={item.result.time_segment || 'anytime'}
                              onChange={e => updateItem(item.id, i => ({ ...i, result: { ...i.result, time_segment: e.target.value } }))}
                              className="text-caption2 px-1.5 py-0.5 rounded border border-border bg-transparent text-foreground">
                              <option value="morning">☀ 上午</option>
                              <option value="afternoon">🌤 下午</option>
                              <option value="evening">🌙 晚上</option>
                              <option value="anytime">📌 任何时间</option>
                            </select>
                          )}
                          <div className="flex items-center gap-1">
                            <Clock size={10} className="text-muted-foreground/50" />
                            <input type="time" value={item.result.start_time || ''}
                              onChange={e => updateItem(item.id, i => ({ ...i, result: { ...i.result, start_time: e.target.value } }))}
                              className="text-caption2 px-1 py-0.5 rounded border border-border bg-transparent text-foreground w-[72px]" />
                            <span className="text-caption2 text-muted-foreground/40">→</span>
                            <input type="time" value={item.result.end_time || ''}
                              onChange={e => updateItem(item.id, i => ({ ...i, result: withEnd(i.result, e.target.value) }))}
                              className="text-caption2 px-1 py-0.5 rounded border border-border bg-transparent text-foreground w-[72px]" />
                          </div>
                          {item.result.type !== 'due' && (item.result.type === 'recap' || !!item.result.start_time) && (
                            <label className="flex items-center gap-1 text-caption2 text-muted-foreground">
                              <input type="number" inputMode="numeric" min={1} max={1440}
                                aria-label={lang === 'zh' ? '时长（分钟）' : 'Duration (minutes)'}
                                value={item.result.duration_minutes ?? ''}
                                onChange={e => updateItem(item.id, i => ({ ...i, result: withDuration(i.result, e.target.value === '' ? undefined : Number(e.target.value)) }))}
                                className="w-12 rounded border border-border bg-transparent px-1 py-0.5 text-caption2 text-foreground" />
                              {lang === 'zh' ? '分钟' : 'min'}
                            </label>
                          )}
                        </div>
                      )}
                      {item.confirmed && item.result.start_time && (
                        <p className="text-caption2 text-muted-foreground">
                          ⏰ {item.result.start_time}{item.result.end_time && ` → ${item.result.end_time}`}{item.result.duration_minutes ? ` (${item.result.duration_minutes}分钟)` : ''}
                        </p>
                      )}

                      {/* Detail toggle */}
                      {(() => {
                        const orig = cleanFillerWords(item.editedOriginal || item.result.original_text || '');
                        const title = item.editedTitle || item.result.title;
                        const shouldShow = orig.length > title.length * 1.3 && orig.length - title.length > 10;
                        if (!shouldShow) return null;
                        return (
                          <>
                            <button onClick={() => setShowOriginalId(showOriginalId === item.id ? null : item.id)}
                              className="flex items-center gap-1 text-caption2 text-muted-foreground/60 hover:text-muted-foreground">
                              {showOriginalId === item.id ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                              {showOriginalId === item.id ? t('chatbot.collapseDetail') : t('chatbot.expandDetail')}
                            </button>
                            {showOriginalId === item.id && (
                              item.confirmed ? (
                                <p className="text-caption text-muted-foreground/70 bg-secondary/50 rounded-lg px-2 py-1.5">{orig}</p>
                              ) : (
                                <textarea value={item.editedOriginal || orig}
                                  onChange={e => updateItem(item.id, i => ({ ...i, editedOriginal: e.target.value }))}
                                  className="text-caption text-muted-foreground/70 bg-secondary/50 rounded-lg px-2 py-1.5 w-full resize-none focus:outline-none focus:ring-1 focus:ring-primary/30 min-h-[40px]" rows={3} />
                              )
                            )}
                          </>
                        );
                      })()}

                      {/* Tags */}
                      {item.result.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {item.result.tags.map(tag => (
                            <span key={tag} className="text-caption2 px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">#{tag}</span>
                          ))}
                        </div>
                      )}

                      {/* Confirm */}
                      {!item.confirmed && (
                        <button onClick={() => confirmItem(item.id)}
                          className="w-full flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 mt-1">
                          {t('chatbot.confirmAdd')} <ArrowRight size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              }
              return null;
            })}

            {/* Interim */}
            {isListening && interimText && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-sm bg-muted/40 border border-border text-muted-foreground">
                  {interimText}
                </div>
              </div>
            )}

            {/* Loading */}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm bg-muted/60 border border-border px-3 py-2 flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin text-primary" />
                  <span className="text-xs text-muted-foreground">{t('chatbot.analyzing')}</span>
                </div>
              </div>
            )}

            {/* Listening indicator */}
            {isListening && !interimText && chatMessages.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-6">
                <InkWaveform pulse={speechPulse} className="max-w-xs" />
                <span className="text-sm text-muted-foreground">{t('chatbot.listening')}</span>
              </div>
            )}
          </div>

          {/* Confirm all */}
          {unconfirmedCount > 1 && (
            <div className="mt-2">
              <button onClick={confirmAll}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90">
                {t('chatbot.confirmAll')} ({unconfirmedCount}) <Check size={14} />
              </button>
            </div>
          )}

          {/* Bottom input + mic */}
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              placeholder={t('chatbot.typePlaceholder') || '输入文字...'}
              className="flex-1 text-sm bg-muted/50 border border-border rounded-full px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary/30 text-foreground placeholder:text-muted-foreground/50"
              onKeyDown={e => {
                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent)) && (e.target as HTMLInputElement).value.trim()) {
                  const val = (e.target as HTMLInputElement).value;
                  classify(val);
                  (e.target as HTMLInputElement).value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={toggleDictLang}
              aria-label={dictLang === 'zh-CN' ? 'Listening for Chinese. Switch to English' : 'Listening for English. Switch to Chinese'}
              data-testid="voice-sheet-dictation-lang"
              className="inline-flex h-10 flex-shrink-0 items-center rounded-full bg-[hsl(var(--surface-inset))] px-3 text-footnote font-medium text-foreground/80 transition-colors hover:text-foreground"
            >
              {dictLang === 'zh-CN' ? '中文' : 'English'}
            </button>
            <button onClick={toggleListening}
              type="button"
              aria-label={isListening ? (t('chatbot.stopListening') || 'Stop listening') : (t('chatbot.startListening') || 'Start voice input')}
              title={isListening ? (t('chatbot.stopListening') || 'Stop listening') : (t('chatbot.startListening') || 'Start voice input')}
              className={cn(
                "flex items-center justify-center w-10 h-10 rounded-full transition-all",
                isListening
                  ? "bg-destructive text-destructive-foreground"
                  : "border border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
              )}>
              {isListening ? <Square size={14} className="fill-current" /> : <Mic size={16} />}
            </button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
