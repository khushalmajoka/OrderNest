// A jump this big is more likely a typing mistake than a new slip book
export const BIG_JUMP = 100;

// Asks twice before the counting jumps far ahead: a warning, then "are you sure".
export const confirmJump = (next, number) => {
  if (next === null || number - next <= BIG_JUMP) return true;
  return (
    window.confirm(
      `Warning: ${number} is much higher than the next number, ${next}. Is it a typing mistake?\n\nPress OK only if ${number} is right. Press Cancel to correct it.`
    ) &&
    window.confirm(`Please confirm: yes, use ${number}. The orders after it will be numbered from ${number + 1}.`)
  );
};
