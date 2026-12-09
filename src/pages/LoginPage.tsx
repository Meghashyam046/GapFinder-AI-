import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { TextInput } from '../components/common/FormField';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../hooks/useAuth';
import { AuthLayout } from '../layouts/AuthLayout';
import { extractErrorMessage } from '../utils/formatters';

export function LoginPage() {
  const { login, demoLogin } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login({ email, password });
      showToast('Welcome back', 'success');
      navigate('/dashboard');
    } catch (err) {
      showToast('Sign in failed', 'error', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setDemoLoading(true);
    try {
      await demoLogin();
      showToast('Signed in to Demo Student workspace', 'success');
      navigate('/dashboard');
    } catch (err) {
      showToast('Demo login unavailable', 'error', extractErrorMessage(err));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to your study clinic"
      subtitle="Access your diagnostic gap reports, grounded quizzes, and revision plans."
    >
      <Card padding="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <TextInput
            id="login-email"
            label="Email Address"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@university.edu"
          />

          <TextInput
            id="login-password"
            label="Password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
          />

          <Button type="submit" className="w-full" isLoading={submitting}>
            Sign In
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <span>or explore instantly</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        <Button
          type="button"
          variant="secondary"
          className="w-full"
          isLoading={demoLoading}
          leftIcon={<Sparkles className="h-4 w-4 text-sky-400" />}
          onClick={handleDemoLogin}
        >
          Demo Login (Pre-Loaded OS Exam)
        </Button>

        <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
          New to GapFinder AI?{' '}
          <Link
            to="/register"
            className="font-semibold text-sky-600 dark:text-sky-400 hover:underline"
          >
            Create student account
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}
