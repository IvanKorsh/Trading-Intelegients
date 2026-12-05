import React, { useState, useEffect, useRef } from 'react';

export interface NumericInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value?: number | null;
  rawValue?: string;
  onChange?: (val: number | undefined) => void;
  onRawChange?: (raw: string, parsed: number | undefined) => void;
  allowNegative?: boolean;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  suffix?: string;
  selectAllOnFocus?: boolean;
  inlineError?: boolean;
}

/**
 * Sanitizes input text, normalizing commas to dots, handling minus sign typing intelligently,
 * and supporting intermediate editing states without native HTML5 number validation glitches.
 */
export function sanitizeNumericText(
  val: string,
  prevVal: string,
  allowNegative = true
): { valid: boolean; text: string } {
  // 1. Replace commas with dots
  let s = val.replace(/,/g, '.');

  // If user typed '.' as first char -> '0.'
  if (s === '.') s = '0.';
  if (s === '-.') s = '-0.';

  // 2. Intelligently handle negative sign typing
  if (allowNegative) {
    // If user typed "-" at the end of a positive number (e.g. "0-", "5-") -> toggle to negative ("-0", "-5")
    if (s.endsWith('-') && s.length > 1 && !s.startsWith('-')) {
      s = '-' + s.slice(0, -1);
    }
    // If user had "0" and typed "-1" resulting in "0-1" -> convert to "-1"
    if (/^0-\d/.test(s)) {
      s = '-' + s.replace(/^0-/, '');
    }
    // If multiple minuses exist (e.g. "-5-") -> toggle minus off to "5"
    if (s.startsWith('-') && s.slice(1).includes('-')) {
      s = s.replace(/-/g, '');
    }
  } else {
    s = s.replace(/-/g, '');
  }

  // 3. Handle redundant leading zeros (e.g. "-01" -> "-1", "05" -> "5", while preserving "0.", "-0.", "0", "-0")
  if (/^-?0[0-9]/.test(s)) {
    const isNeg = s.startsWith('-');
    const withoutSign = isNeg ? s.slice(1) : s;
    const stripped = withoutSign.replace(/^0+/, '');
    s = (isNeg ? '-' : '') + (stripped === '' ? '0' : stripped);
  }

  // 4. Validate against decimal number regex
  const regex = allowNegative
    ? /^[+-]?(\d+(\.\d*)?|\.\d*)?$/
    : /^(\d+(\.\d*)?|\.\d*)?$/;

  if (regex.test(s)) {
    return { valid: true, text: s };
  }

  // If text is invalid (e.g. letters or multiple dots), revert to previous value
  return { valid: false, text: prevVal };
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  rawValue,
  onChange,
  onRawChange,
  allowNegative = true,
  min,
  max,
  precision,
  suffix,
  selectAllOnFocus = true,
  inlineError = false,
  className = '',
  placeholder,
  disabled = false,
  autoFocus = false,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const isControlledRaw = rawValue !== undefined;
  const [internalText, setInternalText] = useState<string>(() => {
    if (isControlledRaw) return rawValue;
    if (value !== undefined && value !== null) return String(value);
    return '';
  });

  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync external value when NOT focused (or if controlled rawValue changes)
  useEffect(() => {
    if (isControlledRaw) {
      setInternalText(rawValue);
    } else if (!isFocused) {
      const nextStr = value !== undefined && value !== null ? String(value) : '';
      setInternalText(nextStr);
    }
  }, [value, rawValue, isFocused, isControlledRaw]);

  const parseNumber = (text: string): number | undefined => {
    const trimmed = text.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '+' || trimmed === '.' || trimmed === '-.') {
      return undefined;
    }
    const num = parseFloat(trimmed);
    return isNaN(num) ? undefined : num;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = e.target.value;
    const sanitized = sanitizeNumericText(incoming, internalText, allowNegative);

    if (sanitized.valid) {
      setInternalText(sanitized.text);
      const parsed = parseNumber(sanitized.text);

      if (onRawChange) {
        onRawChange(sanitized.text, parsed);
      }
      if (onChange) {
        onChange(parsed);
      }
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    if (selectAllOnFocus) {
      e.target.select();
    }
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);

    // Clean up intermediate states on blur (e.g. standalone "-", ".")
    let finalText = internalText.trim();
    if (finalText === '-' || finalText === '+' || finalText === '.' || finalText === '-.') {
      finalText = '';
    } else if (finalText !== '') {
      let num = parseFloat(finalText);
      if (!isNaN(num)) {
        if (min !== undefined && num < min) num = min;
        if (max !== undefined && num > max) num = max;
        if (precision !== undefined) {
          finalText = Number(num.toFixed(precision)).toString();
        } else {
          finalText = num.toString();
        }
      } else {
        finalText = '';
      }
    }

    setInternalText(finalText);
    const parsed = parseNumber(finalText);

    if (onRawChange) {
      onRawChange(finalText, parsed);
    }
    if (onChange) {
      onChange(parsed);
    }

    onBlur?.(e);
  };

  const handleKeyDownInternal = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Up / Down arrow keys for increment / decrement
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const currentNum = parseNumber(internalText) ?? 0;
      const stepVal = rest.step ? Number(rest.step) : 0.1;
      const delta = e.key === 'ArrowUp' ? stepVal : -stepVal;
      let nextNum = Number((currentNum + delta).toFixed(4));
      if (!allowNegative && nextNum < 0) nextNum = 0;
      if (min !== undefined && nextNum < min) nextNum = min;
      if (max !== undefined && nextNum > max) nextNum = max;

      const nextStr = precision !== undefined
        ? Number(nextNum.toFixed(precision)).toString()
        : nextNum.toString();

      setInternalText(nextStr);
      if (onRawChange) onRawChange(nextStr, nextNum);
      if (onChange) onChange(nextNum);
      return;
    }

    onKeyDown?.(e);
  };

  // Base styling with proper focus state, compact sizing, and suffix handling
  const defaultStyles =
    'w-full bg-[#121315] border border-[#26282c] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] focus:ring-1 focus:ring-[#4b4e57]/40 transition min-w-0';

  return (
    <div className="relative w-full min-w-0">
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={internalText}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDownInternal}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        className={`${defaultStyles} ${suffix ? 'pr-7' : ''} ${
          inlineError ? 'border-[#f87171] focus:border-[#f87171] focus:ring-[#f87171]/20' : ''
        } ${className}`}
        {...rest}
      />
      {suffix && (
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#5a5d64] pointer-events-none select-none">
          {suffix}
        </span>
      )}
    </div>
  );
};
