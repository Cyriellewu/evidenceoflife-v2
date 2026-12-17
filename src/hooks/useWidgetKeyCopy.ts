import { useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/hooks/useLanguage';
import { buildWidgetKeyPayload, copyAsync } from '@/lib/widgetExport';

/**
 * Copies the personal Scriptable widget key (created through the `widget-api`
 * edge function) to the clipboard and toasts the result. Lives in Settings →
 * Connections; the logic and messages are the ones the Map header used to own.
 */
export function useWidgetKeyCopy(): () => Promise<void> {
  const { lang } = useLanguage();
  return useCallback(async () => {
    try {
      await copyAsync(async () => {
        const { supabase } = await import('@/integrations/supabase/client');
        const { data, error } = await supabase.functions.invoke('widget-api', { body: { action: 'create-token' } });
        if (error || !data?.token) throw error ?? new Error('no token');
        return buildWidgetKeyPayload(data.token, import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
      });
      toast.success(lang === 'zh' ? '小组件钥匙已复制。打开 Scriptable 运行一次脚本即可连上。' : 'Widget key copied. Run the script once in Scriptable to connect.');
    } catch {
      toast.error(lang === 'zh' ? '没能生成钥匙，请再试一次' : 'Could not create a widget key, try again');
    }
  }, [lang]);
}
