"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";

/**
 * Trello sends the user here after they authorize ClearPath. Trello puts the token
 * in the URL fragment (#token=...), which never reaches the server. This page reads
 * the fragment in the browser, sends the token to the server once, then goes back
 * to the workspace.
 */
export default function TrelloCallbackPage() {
  const { t } = useI18n();
  const started = useRef(false);
  const [state, setState] = useState<"working" | "done" | "error">("working");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [backHref, setBackHref] = useState("/dashboard");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    let target = "/dashboard";
    try {
      target = window.sessionStorage.getItem("clearpath.trelloReturn") || "/dashboard";
    } catch {
      // ignore storage errors
    }
    setBackHref(target);

    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    const token = hash.get("token") || query.get("token") || "";
    const trelloError = hash.get("error") || query.get("error") || "";

    if (!token) {
      setState("error");
      setErrorKey(trelloError ? null : "int.trelloCallbackNoToken");
      setDetail(trelloError);
      return;
    }

    (async () => {
      try {
        const res = await fetch("/api/integrations/trello/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = (await res.json()) as { error?: string; username?: string };
        if (!res.ok) throw new Error(data.error || "");
        try {
          window.sessionStorage.removeItem("clearpath.trelloReturn");
        } catch {
          // ignore storage errors
        }
        setState("done");
        window.setTimeout(() => {
          window.location.href = target;
        }, 1000);
      } catch (e) {
        setState("error");
        setErrorKey("int.trelloConnectError");
        setDetail(e instanceof Error ? e.message : "");
      }
    })();
  }, []);

  return (
    <div className="mx-auto max-w-lg">
      <div className="card space-y-3">
        <h1 className="text-lg font-bold">Trello</h1>
        {state === "working" ? <p className="text-sm text-slate-600">{t("int.trelloCallbackSaving")}</p> : null}
        {state === "done" ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{t("int.trelloCallbackSuccess")}</p>
        ) : null}
        {state === "error" ? (
          <div className="space-y-2">
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {errorKey ? t(errorKey) : t("int.trelloConnectError")}
              {detail ? <span className="mt-1 block text-xs">{detail}</span> : null}
            </p>
            <Link href={backHref} className="btn-secondary !py-1.5 text-xs">
              {t("int.trelloCallbackBack")}
            </Link>
          </div>
        ) : null}
        {state === "done" ? (
          <Link href={backHref} className="btn-secondary !py-1.5 text-xs">
            {t("int.trelloCallbackBack")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
