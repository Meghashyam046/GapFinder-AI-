import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { TextArea, TextInput } from '../components/common/FormField';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../hooks/useAuth';
import { useDashboardOverview } from '../hooks/useStudyQueries';
import { extractErrorMessage, formatDateShort, formatStudyMinutes } from '../utils/formatters';

export function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const { showToast } = useToast();
  const { data: overview } = useDashboardOverview();

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [targetExam, setTargetExam] = useState(user?.target_exam ?? '');
  const [studyGoal, setStudyGoal] = useState(user?.study_goal ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        full_name: fullName,
        target_exam: targetExam,
        study_goal: studyGoal,
      });
      showToast('Profile updated', 'success');
    } catch (err) {
      showToast('Update failed', 'error', extractErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await updateProfile({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Password updated', 'success');
    } catch (err) {
      showToast('Password change failed', 'error', extractErrorMessage(err));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Student Profile</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Member since {formatDateShort(user?.created_at)} · {user?.email}
        </p>
      </div>

      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card padding="sm">
            <p className="text-xs text-slate-500 dark:text-slate-400">Average Accuracy</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {overview.kpis.average_score_pct.toFixed(1)}%
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs text-slate-500 dark:text-slate-400">Diagnostics Taken</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {overview.kpis.total_quizzes}
            </p>
          </Card>
          <Card padding="sm">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Study Time</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatStudyMinutes(overview.kpis.total_study_minutes)}
            </p>
          </Card>
        </div>
      )}

      <Card padding="lg">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Academic Details
        </h3>
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <TextInput
            id="prof-name"
            label="Full Name"
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />

          <TextInput
            id="prof-exam"
            label="Target Exam / Course"
            type="text"
            value={targetExam}
            onChange={(e) => setTargetExam(e.target.value)}
          />

          <TextArea
            id="prof-goal"
            label="Study Goal"
            rows={3}
            value={studyGoal}
            onChange={(e) => setStudyGoal(e.target.value)}
          />

          <Button
            type="submit"
            isLoading={savingProfile}
            leftIcon={<Save className="h-4 w-4" />}
          >
            Save Profile
          </Button>
        </form>
      </Card>

      <Card padding="lg">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Security & Password
        </h3>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <TextInput
            id="curr-pass"
            label="Current Password"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />

          <TextInput
            id="new-pass"
            label="New Password (minimum 8 characters)"
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />

          <Button type="submit" variant="secondary" isLoading={savingPassword}>
            Update Password
          </Button>
        </form>
      </Card>
    </div>
  );
}
