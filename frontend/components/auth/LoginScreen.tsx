"use client";

import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { AuthSplitLayout } from "@/components/AuthSplitLayout";
import { DemoAccounts } from "@/components/auth/DemoAccounts";
import { DEMO_ACCOUNTS, type DemoAccount } from "@/lib/demo-accounts";

interface LoginScreenProps {
  next?: string;
  demoPassword?: string;
}

export function LoginScreen({ next, demoPassword }: LoginScreenProps) {
  const [picked, setPicked] = useState<{ account: DemoAccount; count: number } | null>(null);
  const initial = picked && demoPassword ? { identifier: picked.account.email, password: demoPassword } : undefined;
  const pick = (account: DemoAccount) => setPicked((cur) => ({ account, count: (cur?.count ?? 0) + 1 }));
  return (
    <AuthSplitLayout aside={demoPassword && <DemoAccounts accounts={DEMO_ACCOUNTS} password={demoPassword} onPick={pick} tone="brand" className="mt-section hidden max-w-auth lg:flex" />}>
      <AuthForm key={picked?.count ?? 0} mode="login" next={next} initial={initial} />
      {demoPassword && <DemoAccounts accounts={DEMO_ACCOUNTS} password={demoPassword} onPick={pick} tone="plain" className="mt-section lg:hidden" />}
    </AuthSplitLayout>
  );
}
