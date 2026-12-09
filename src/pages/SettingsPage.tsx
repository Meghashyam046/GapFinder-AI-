import { useState, type FormEvent } from 'react';
import { Moon, Save, Sun } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../hooks/useAuth';
import { API_BASE_URL } from '../utils/constants';
import { extractErrorMessage } from '../utils/formatters';

export function SettingsPage() {
  const { user, updateProfile, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const [quizLength, setQuizLength] = useState<number>(user?.preferred_quiz_length ?? 8);
  const [saving, setSaving] = useState(false);

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ preferred_quiz_length: quizLength });
      showToast('Diagnostic preferences saved', 'success');
    } catch (err) {
      showToast('Failed to save settings', 'error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Settings</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize your diagnostic quiz defaults and interface appearance.
        </p>
      </div>

      <Card padding="lg">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Appearance</h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Switch between clinical dark mode and daylight mode.
        </p>

        <div className="mt-4 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0B1120] p-1">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
              theme === 'dark'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            Dark Mode
          </button>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
              theme === 'light'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            Light Mode
          </button>
        </div>
      </Card>

      <Card padding="lg">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Diagnostic Quiz Defaults
        </h3>
        <form onSubmit={handleSavePrefs} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="pref-quiz-len"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Default Question Count ({quizLength})
            </label>
            <input
              id="pref-quiz-len"
              type="range"
              min={3}
              max={25}
              value={quizLength}
              onChange={(e) => setQuizLength(Number(e.target.value))}
              className="w-full max-w-sm accent-sky-500 cursor-pointer"
            />
          </div>

          <Button type="submit" isLoading={saving} leftIcon={<Save className="h-4 w-4" />}>
            Save Preferences
          </Button>
        </form>
      </Card>

      <Card padding="lg">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Session & API</h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
          Backend Endpoint: {API_BASE_URL}
        </p>
        <div className="mt-4">
          <Button variant="danger" size="sm" onClick={logout}>
            Sign Out of Current Session
          </Button>
        </div>
      </Card>
    </div>
  );
}
