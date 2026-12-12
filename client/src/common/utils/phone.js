// What a customer's phone box keeps: the 10 digits of an Indian mobile number.
// A pasted "+91 98765 43210" or "098765 43210" loses the country code or the 0
// in front first. Cutting to 10 digits straight away kept the wrong ten.
export const cleanPhone = (value) => {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 14 && digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.length > 10 && digits.startsWith("0")) digits = digits.replace(/^0(91(?=\d{10}$))?/, "");
  return digits.slice(0, 10);
};
