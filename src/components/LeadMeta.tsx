import { assetFields } from '../lib/lead-meta';
export function LeadMeta({
  data = {},
  readOnly = false,
}: {
  data?: Record<string, string>;
  readOnly?: boolean;
}) {
  return (
    <div className="leadAssets">
      <strong>Facebook & WhatsApp</strong>
      <p>
        {readOnly
          ? 'Recorded by sales. Confirm ownership before connecting.'
          : 'Capture what the owner already has. Leave unknown fields blank. Never enter passwords, access tokens or one-time codes.'}
      </p>
      {readOnly && !Object.keys(data).length && <small>No details recorded yet.</small>}
      {[assetFields.slice(0, 2), assetFields.slice(2)].map((group, i) => {
        const fields = (
          <div className="fields">
            {group.map(([key, label, opts]) =>
              readOnly ? (
                data[key] && (
                  <div key={key}>
                    <small>{label}</small>
                    <div>{data[key]}</div>
                  </div>
                )
              ) : (
                <label key={key}>
                  {label}
                  {typeof opts === 'string' ? (
                    <input
                      name={key}
                      defaultValue={data[key]}
                      placeholder={opts}
                      maxLength={180}
                      inputMode={key === 'page' ? 'text' : key === 'whatsapp' ? 'tel' : 'numeric'}
                      autoComplete="off"
                    />
                  ) : (
                    <select name={key} defaultValue={data[key] || 'Unknown'}>
                      {opts.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  )}
                </label>
              ),
            )}
          </div>
        );
        return i && !readOnly ? (
          <details key={i}>
            <summary>Account, app & catalogue details</summary>
            {fields}
          </details>
        ) : (
          <div key={i}>{fields}</div>
        );
      })}
    </div>
  );
}
