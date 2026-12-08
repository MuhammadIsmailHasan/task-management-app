import { BaseButton } from "@/components/shared/BaseButton";
import type { DemoAccount } from "@/lib/demo-accounts";
import { cn } from "@/lib/utils";

const TONE = {
  brand: {
    panel: "bg-on-brand-soft text-on-brand",
    muted: "text-on-brand-muted",
    divider: "divide-on-brand-soft",
    button: "border-on-brand-soft bg-transparent text-on-brand hover:bg-on-brand-soft hover:text-on-brand",
  },
  plain: {
    panel: "border border-line bg-surface text-ink",
    muted: "text-ink-muted",
    divider: "divide-line",
    button: "bg-surface-raised hover:bg-surface-sunken",
  },
} as const;

interface DemoAccountsProps {
  accounts: readonly DemoAccount[];
  password: string;
  onPick: (account: DemoAccount) => void;
  tone: keyof typeof TONE;
  className?: string;
}

export function DemoAccounts({ accounts, password, onPick, tone, className }: DemoAccountsProps) {
  const style = TONE[tone];
  return (
    <section aria-label="Demo accounts" className={cn("flex w-full flex-col gap-3 rounded-ui p-item", style.panel, className)}>
      <h3 className="font-heading text-base font-semibold">Try a demo account</h3>
      <p className={cn("text-sm", style.muted)}>
        Pick a role to fill the form. Password: <code className="font-semibold">{password}</code>
      </p>
      <ul className={cn("flex flex-col divide-y", style.divider)}>
        {accounts.map((account) => (
          <li key={account.email} className="flex items-center justify-between gap-field py-2">
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold">{account.role}</span>
              <span className={cn("truncate text-xs", style.muted)}>{account.email}</span>
            </div>
            <BaseButton variant={tone === "brand" ? "ghost" : "secondary"} size="sm" className={style.button} aria-label={`Use ${account.role} account`} onClick={() => onPick(account)}>
              Use
            </BaseButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
