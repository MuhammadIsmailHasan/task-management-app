import { BaseButton } from "@/components/shared/BaseButton";
import { BaseCard } from "@/components/shared/BaseCard";
import type { DemoAccount } from "@/lib/demo-accounts";

interface DemoAccountsProps {
  accounts: readonly DemoAccount[];
  password: string;
  onPick: (account: DemoAccount) => void;
  className?: string;
}

export function DemoAccounts({ accounts, password, onPick, className }: DemoAccountsProps) {
  return (
    <BaseCard title="Try a demo account" className={className}>
      <p className="text-sm text-ink-muted">
        Pick a role to fill the form. Password: <code className="font-semibold text-ink">{password}</code>
      </p>
      <ul className="flex flex-col gap-label">
        {accounts.map((account) => (
          <li key={account.email} className="flex items-center justify-between gap-field rounded-ui bg-surface px-3 py-2">
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold">{account.role}</span>
              <span className="truncate text-xs text-ink-muted">{account.email}</span>
            </div>
            <BaseButton variant="secondary" size="sm" aria-label={`Use ${account.role} account`} onClick={() => onPick(account)}>
              Use
            </BaseButton>
          </li>
        ))}
      </ul>
    </BaseCard>
  );
}
