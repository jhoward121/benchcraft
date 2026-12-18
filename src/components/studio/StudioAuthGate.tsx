import { useState } from 'react';
import { ArrowLeft, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';

interface StudioAuthGateProps {
  onAuthenticated: (username: string) => void;
  onReturnPublic: () => void;
}

export function StudioAuthGate({ onAuthenticated, onReturnPublic }: StudioAuthGateProps) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.loginAdmin(username, password);
      onAuthenticated(res.username || username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#1C1917] dark-blueprint p-4">
      <div className="w-full max-w-md rounded-3xl border border-stone-700 bg-[#FBF8F3] p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1C1917] text-amber-400">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-editorial text-xl font-bold text-[#1C1917]">
              BenchCraft Owner Studio
            </h1>
            <p className="text-xs text-[#78716C]">
              Sign in to manage curation, affiliate IDs &amp; ad campaigns
            </p>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1C1917] mb-1">
              Owner Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm focus:border-[#B45309] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1C1917] mb-1">
              Owner Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoFocus
              className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3.5 py-2.5 text-sm focus:border-[#B45309] focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#B45309] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing In...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" />
                Unlock Owner Studio
              </>
            )}
          </button>
        </form>

        <div className="border-t border-[#E6DCD0] pt-4 text-center">
          <button
            type="button"
            onClick={onReturnPublic}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#B45309] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Public Consumer Site
          </button>
        </div>
      </div>
    </div>
  );
}
