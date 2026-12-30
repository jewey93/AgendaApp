/** Saves the recovery key as a small text file on the person's own device. */
export function downloadRecoveryKey(recoveryKey, email) {
  const text = [
    "Daily Agenda recovery key",
    "",
    recoveryKey,
    "",
    `Account: ${email || ""}`,
    "",
    "Use this if you forget your passphrase. Anyone who has it and can log in",
    "to your account can open your agenda, so keep it somewhere private.",
    "Daily Agenda has no copy of it and can't replace it for you.",
    "",
  ].join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "daily-agenda-recovery-key.txt";
  a.click();
  URL.revokeObjectURL(url);
}
