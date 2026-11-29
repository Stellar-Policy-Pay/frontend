"use client";

import { useState } from "react";

export function CodeExample({ title, text }: { title: string; text: string }) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      setMessage("Select the code to copy it");
    }
  }

  return <figure className="guide-code">
    <figcaption>
      <strong>{title}</strong>
      <div>
        <span role="status">{message}</span>
        <button type="button" onClick={() => void copy()} aria-label={"Copy " + title.toLowerCase()}>Copy</button>
      </div>
    </figcaption>
    <pre tabIndex={0} aria-label={title}><code>{text}</code></pre>
  </figure>;
}
