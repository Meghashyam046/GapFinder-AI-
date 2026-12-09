import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PageSkeleton } from './components/common/Skeleton';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { useAuth } from './hooks/useAuth';
import { AppLayout } from './layouts/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { ExplainTopicPage } from './pages/ExplainTopicPage';
import { GapReportPage } from './pages/GapReportPage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { QuizPage } from './pages/QuizPage';
import { QuizResultPage } from './pages/QuizResultPage';
import { RegisterPage } from './pages/RegisterPage';
import { RevisionPlanPage } from './pages/RevisionPlanPage';
import { SettingsPage } from './pages/SettingsPage';
import { TopicMapPage } from './pages/TopicMapPage';
import { UploadPage } from './pages/UploadPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function AuthLoadingShell() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] p-8">
      <PageSkeleton />
    </div>
  );
}

function ProtectedOutlet() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <AuthLoadingShell />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  );
}

function PublicOnlyOutlet() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <AuthLoadingShell />;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route element={<PublicOnlyOutlet />}>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                </Route>

                <Route element={<ProtectedOutlet />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/upload" element={<UploadPage />} />
                  <Route path="/topics" element={<TopicMapPage />} />
                  <Route path="/quiz" element={<QuizPage />} />
                  <Route path="/quiz/result/:attemptId" element={<QuizResultPage />} />
                  <Route path="/gap-report" element={<GapReportPage />} />
                  <Route path="/revision-plan" element={<RevisionPlanPage />} />
                  <Route path="/explain" element={<ExplainTopicPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
