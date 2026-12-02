import { useId } from "react";
import styles from "./AssessmentAccess.module.css";

export function AssessmentAccess({
  code,
  onChange,
  disabled,
}: {
  code: string;
  onChange: (code: string) => void;
  disabled: boolean;
}) {
  const fieldId = useId();
  return (
    <details className={styles.access} onToggle={(event) => {
      if (!event.currentTarget.open) onChange("");
    }}>
      <summary>Acesso reservado da banca</summary>
      <label htmlFor={fieldId}>Código de acesso</label>
      <input
        id={fieldId}
        type="password"
        autoComplete="off"
        maxLength={256}
        value={code}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      />
    </details>
  );
}
