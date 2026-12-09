import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { TextInput } from '../components/common/FormField';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../hooks/useAuth';
import { AuthLayout } from '../layouts/AuthLayout';
import { extractErrorMessage } from '../utils/formatters';

export function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [targetExam, setTargetExam] = useState('');
  const [studyGoal, setStudyGoal] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await register({
        full_name: fullName,
        email,
        password,
        target_exam: targetExam || undefined,
        study_goal: studyGoal || undefined,
      });
      showToast('Account created', 'success', 'Start by uploading your study materials.');
      navigate('/upload');
    } catch (err) {
      showToast('Registration failed', 'error', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your student account"
      subtitle="Set your exam target and start diagnosing syllabus gaps."
    >
      <Card padding="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <TextInput
            id="reg-name"
            label="Full Name"
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Alex Rivera"
          />

          <TextInput
            id="reg-email"
            label="Email Address"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@university.edu"
          />

          <TextInput
            id="reg-password"
            label="Password (minimum 8 characters)"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Create a strong password"
          />

          <TextInput
            id="reg-exam"
            label="Target Exam / Course (optional)"
            type="text"
            value={targetExam}
            onChange={(e) => setTargetExam(e.target.value)}
            placeholder="e.g., CS-301 Operating Systems Final"
          />

          <TextInput
            id="reg-goal"
            label="Study Goal (optional)"
            type="text"
            value={studyGoal}
            onChange={(e) => setStudyGoal(e.target.value)}
            placeholder="e.g., Score 85%+ across all core modules"
          />

          <Button type="submit" className="w-full" isLoading={submitting}>
            Create Account
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-sky-600 dark:text-sky-400 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}
