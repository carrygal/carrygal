"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Download, ExternalLink, MessageCircle, QrCode, RefreshCw, Share2, Users } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/controls";
import { CopyButton } from "./copy-button";
import { regeneratePublicLinkAction, setEventFlagAction } from "@/server/actions/events";

export function ShareDialog({
  eventId,
  eventTitle,
  openUrl,
  openRegistration,
  trigger,
}: {
  eventId: string;
  eventTitle: string;
  openUrl: string;
  openRegistration: boolean;
  trigger?: React.ReactNode;
}) {
  const [enabled, setEnabled] = useState(openRegistration);
  const [pending, start] = useTransition();
  const [qrKey, setQrKey] = useState(0);
  const message = `Vabljeni na dogodek »${eventTitle}«. Prosim, potrdite udeležbo: ${openUrl}`;

  return (
    <Dialog>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Share2 /> Povabi
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title="Povabite goste" description="Izberite način, ki najbolj ustreza vašim gostom." size="md">
        <div className="flex flex-col gap-5">
          <div className="rounded-lg border border-line p-4">
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 size-4 text-ink-3" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">Osebna vabila</div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
                  Vsak gost dobi svojo povezavo. Tako natančno veste, kdo je odgovoril, in gost lahko odgovor pozneje spremeni.
                </p>
                <Button asChild size="sm" variant="secondary" className="mt-3">
                  <Link href={`/dogodki/${eventId}/gostje`}>Odpri seznam gostov</Link>
                </Button>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-line p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">Skupna povezava</div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
                  Ena povezava za vse, npr. v skupinskem klepetu. Vsak, ki jo odpre, se prijavi z imenom.
                </p>
              </div>
              <Switch
                checked={enabled}
                disabled={pending}
                aria-label="Omogoči skupno povezavo"
                onCheckedChange={(v) =>
                  start(async () => {
                    const r = await setEventFlagAction(eventId, "openRegistration", v);
                    if (r?.ok) setEnabled(v);
                    else toast.error(r && !r.ok ? r.error : "Shranjevanje ni uspelo.");
                  })
                }
              />
            </div>
            {enabled ? (
              <div className="mt-4 flex flex-col gap-3">
                <div className="flex gap-2">
                  <Input readOnly value={openUrl} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[12.5px]" aria-label="Skupna povezava" />
                  <CopyButton text={openUrl} label="" aria-label="Kopiraj povezavo" size="icon" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="secondary">
                    <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener">
                      <MessageCircle /> WhatsApp
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="secondary">
                    <a href={`sms:?&body=${encodeURIComponent(message)}`}>SMS</a>
                  </Button>
                  <Button asChild size="sm" variant="secondary">
                    <a href={`mailto:?subject=${encodeURIComponent(`Vabilo: ${eventTitle}`)}&body=${encodeURIComponent(message)}`}>E-pošta</a>
                  </Button>
                  <CopyButton size="sm" text={message} label="Kopiraj sporočilo" />
                  <Button asChild size="sm" variant="ghost">
                    <a href={openUrl} target="_blank" rel="noreferrer">
                      <ExternalLink /> Odpri
                    </a>
                  </Button>
                </div>
                <div className="flex items-center gap-4 rounded-md bg-canvas p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img key={qrKey} src={`/api/events/${eventId}/qr?k=${qrKey}`} alt="QR koda skupne povezave" className="size-28 rounded-sm bg-white p-1" />
                  <div className="text-[13px] leading-relaxed text-ink-2">
                    <div className="flex items-center gap-1.5 font-medium text-ink">
                      <QrCode className="size-4" /> QR koda
                    </div>
                    Natisnite jo na vabilo ali pokažite na zaslonu.
                    <div className="mt-2">
                      <Button asChild size="sm" variant="secondary">
                        <a href={`/api/events/${eventId}/qr?format=png`} download>
                          <Download /> Prenesi PNG
                        </a>
                      </Button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="flex w-fit items-center gap-1.5 text-xs text-ink-3 hover:text-ink"
                  onClick={() =>
                    start(async () => {
                      const r = await regeneratePublicLinkAction(eventId);
                      if (r?.ok) {
                        toast.success(r.message);
                        setQrKey((k) => k + 1);
                      } else if (r) toast.error(r.error);
                    })
                  }
                >
                  <RefreshCw className="size-3" /> Ustvari novo povezavo (stara preneha delovati)
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs text-ink-3">Skupna povezava je izklopljena. Gostje lahko odgovarjajo samo prek osebnih vabil.</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
