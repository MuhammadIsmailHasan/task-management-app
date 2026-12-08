import { LoginScreen } from "@/components/auth/LoginScreen";
import { AuthSplitLayout } from "@/components/AuthSplitLayout";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const demoPassword = process.env.DEMO_PASSWORD || undefined;
  return (
    <AuthSplitLayout>
      <LoginScreen next={next} demoPassword={demoPassword} />
    </AuthSplitLayout>
  );
}
