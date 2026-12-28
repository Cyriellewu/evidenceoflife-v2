import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { copyAsync } from '@/lib/widgetExport';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * Settings rows for the Claude connector (the eol-mcp edge function).
 *
 * Server dependency: widget-api must accept `kind: 'mcp'` on `create-token` and
 * `revoke-tokens` (separate server PR). An older widget-api ignores `kind`, so
 * "Copy key" would mint a widget key (eolw_) that eol-mcp rejects, and "Revoke"
 * would delete the user's widget keys. Deploy the server change first.
 *
 * Renders nothing in demo mode or when signed out (no backend to mint against).
 */
export function ClaudeConnectorRows() {
  const { user, isDemo } = useAuth();
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const [urlCopied, setUrlCopied] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (isDemo || !user) return null;

  const connectorUrl = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/eol-mcp`;

  const copyKey = async () => {
    try {
      await copyAsync(async () => {
        const { supabase } = await import('@/integrations/supabase/client');
        const { data, error } = await supabase.functions.invoke('widget-api', { body: { action: 'create-token', kind: 'mcp' } });
        if (error || !data?.token) throw error ?? new Error('no token');
        return data.token as string;
      });
      toast.success(zh
        ? '钥匙已复制。把它作为 API key 粘贴到 Claude 里，之后不会再显示。'
        : "Key copied. Paste it into Claude as the API key. It won't be shown again.");
    } catch {
      toast.error(zh ? '没能生成钥匙，请再试一次' : "Couldn't create a key. Try again.");
    }
  };

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(connectorUrl);
      setUrlCopied(true);
      window.setTimeout(() => setUrlCopied(false), 1500);
    } catch {
      toast.error(zh ? '没能复制，请再试一次' : "Couldn't copy. Try again.");
    }
  };

  const revoke = async () => {
    try {
      const { supabase } = await import('@/integrations/supabase/client');
      const { error } = await supabase.functions.invoke('widget-api', { body: { action: 'revoke-tokens', kind: 'mcp' } });
      if (error) throw error;
      toast.success(zh ? '钥匙已撤销' : 'Key revoked');
    } catch {
      toast.error(zh ? '没能撤销钥匙，请再试一次' : "Couldn't revoke the key. Try again.");
    }
  };

  return (
    <>
      <div className="flex min-h-[48px] items-center gap-3 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-subhead text-foreground">{zh ? 'Claude 连接器' : 'Claude connector'}</p>
          <p className="text-footnote text-muted-foreground">
            {zh ? '和 Claude 对话，开始计时、记录时间' : 'Talk to Claude to start timers and log time'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void copyKey()}
          aria-label={zh ? '复制 Claude 连接器钥匙' : 'Copy Claude connector key'}
          className="h-9 flex-shrink-0 rounded-full bg-secondary/70 px-4 text-subhead font-medium text-foreground hover:bg-secondary"
        >
          {zh ? '复制钥匙' : 'Copy key'}
        </button>
      </div>
      <div className="flex min-h-[48px] items-center gap-3 px-4 py-2.5">
        <span className="min-w-0 flex-1 truncate text-footnote text-muted-foreground" data-testid="claude-connector-url">{connectorUrl}</span>
        <button
          type="button"
          onClick={() => void copyUrl()}
          aria-label={zh ? '复制连接器地址' : 'Copy connector URL'}
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
        >
          {urlCopied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="flex min-h-[48px] w-full items-center px-4 py-2.5 text-left text-subhead text-destructive hover:bg-secondary/40"
      >
        {zh ? '撤销' : 'Revoke'}
      </button>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{zh ? '撤销 Claude 连接器钥匙？' : 'Revoke the Claude connector key?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {zh
                ? 'Claude 将无法再访问，直到你复制一把新钥匙。小组件钥匙不受影响。'
                : 'Claude will stop working until you copy a new key. Your widget key is not affected.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{zh ? '取消' : 'Cancel'}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void revoke()}>{zh ? '撤销' : 'Revoke'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
