import { LoginScreen } from "@/components/auth/LoginScreen";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const demoPassword = process.env.DEMO_PASSWORD || undefined;
  return <LoginScreen next={next} demoPassword={demoPassword} />;
}
