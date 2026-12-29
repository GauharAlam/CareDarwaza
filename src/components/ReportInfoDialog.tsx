"use client";

import * as React from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  ApiClientError,
  useFacilityReportMutation,
} from "@/hooks/useCareDarwazaApi";
import { getFacilityTypeLabel } from "@/lib/facility-display";
import { REPORT_COPY } from "@/lib/i18n/dictionary";
import {
  formatDual,
  pickText,
  type BilingualText,
  type DisplayLang,
} from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import {
  normalizeIndianPhone,
  reportableFacilityTypeSchema,
  type FacilityReportBody,
  type FacilityReportKind,
  type ReportableFacilityType,
} from "@/lib/validators";

const KINDS: ReadonlyArray<{ value: FacilityReportKind; label: BilingualText }> =
  [
    { value: "PHONE", label: REPORT_COPY.kindPhone },
    { value: "TYPE", label: REPORT_COPY.kindType },
    { value: "OTHER", label: REPORT_COPY.kindOther },
  ];

const FIELD_CLASS =
  "w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-base text-[#0F1E3D] focus-visible:border-[#F97316] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40";

function ChoicePills<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  displayLang,
}: {
  name: string;
  legend: BilingualText;
  options: ReadonlyArray<{ value: T; label: BilingualText }>;
  value: T;
  onChange: (value: T) => void;
  displayLang: DisplayLang;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-[#0F1E3D]">
        {pickText(legend, displayLang)}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "cursor-pointer rounded-full border px-3.5 py-2 text-sm font-semibold leading-[1.45] transition-colors has-focus-visible:ring-2 has-focus-visible:ring-[#F97316]",
              option.value === value
                ? "border-[#0F1E3D] bg-[#0F1E3D] text-white"
                : "border-[#CBD5E1] bg-white text-[#0F1E3D] hover:bg-[#E3ECF7]/60",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {pickText(option.label, displayLang)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface ReportInfoDialogProps {
  facilitySlug: string;
  facilityName: string;
  displayLang: DisplayLang;
  initialKind?: FacilityReportKind;
  /** The button that opens the dialog. */
  children: React.ReactElement;
}

export function ReportInfoDialog({
  facilitySlug,
  facilityName,
  displayLang,
  initialKind = "PHONE",
  children,
}: ReportInfoDialogProps) {
  const fieldId = React.useId();
  const [kind, setKind] = React.useState<FacilityReportKind>(initialKind);
  const [phone, setPhone] = React.useState("");
  const [facilityType, setFacilityType] =
    React.useState<ReportableFacilityType>("GOVERNMENT");
  const [note, setNote] = React.useState("");
  const [fieldError, setFieldError] = React.useState<BilingualText | null>(null);
  const mutation = useFacilityReportMutation(facilitySlug);

  const handleOpenChange = (open: boolean) => {
    if (!open) return;
    setKind(initialKind);
    setPhone("");
    setNote("");
    setFieldError(null);
    mutation.reset();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    let report: FacilityReportBody;
    if (kind === "PHONE") {
      const normalized = normalizeIndianPhone(phone);
      if (!normalized) return setFieldError(REPORT_COPY.phoneInvalid);
      report = { kind, phone: normalized };
    } else if (kind === "TYPE") {
      report = { kind, facilityType };
    } else {
      if (note.trim().length < 5) return setFieldError(REPORT_COPY.noteInvalid);
      report = { kind, note: note.trim() };
    }
    setFieldError(null);
    mutation.mutate(report);
  };

  const requestError =
    mutation.error instanceof ApiClientError
      ? { en: mutation.error.message, hi: mutation.error.messageHi }
      : null;
  const error = fieldError ?? requestError;
  const errorId = `${fieldId}-error`;
  const hindiFont = displayLang === "hi" ? "font-devanagari" : "";

  return (
    <Dialog onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto", hindiFont)}
      >
        {mutation.isSuccess ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <CheckCircle2 className="size-10 text-[#0F766E]" aria-hidden="true" />
            <DialogTitle>{pickText(REPORT_COPY.thanksTitle, displayLang)}</DialogTitle>
            <DialogDescription>
              {pickText(REPORT_COPY.thanksBody, displayLang)}
            </DialogDescription>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <DialogHeader className="pr-8">
              <DialogTitle>
                {formatDual(
                  REPORT_COPY.title.en,
                  REPORT_COPY.title.hi,
                  displayLang,
                )}
              </DialogTitle>
              <DialogDescription>
                {facilityName}. {pickText(REPORT_COPY.intro, displayLang)}
              </DialogDescription>
            </DialogHeader>

            <ChoicePills
              name={`${fieldId}-kind`}
              legend={REPORT_COPY.whatIsWrong}
              options={KINDS}
              value={kind}
              onChange={(next) => {
                setKind(next);
                setFieldError(null);
              }}
              displayLang={displayLang}
            />

            {kind === "PHONE" ? (
              <div className="space-y-2">
                <label
                  htmlFor={`${fieldId}-phone`}
                  className="block text-sm font-semibold text-[#0F1E3D]"
                >
                  {pickText(REPORT_COPY.phoneLabel, displayLang)}
                </label>
                <input
                  id={`${fieldId}-phone`}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={error ? errorId : undefined}
                  className={FIELD_CLASS}
                />
              </div>
            ) : kind === "TYPE" ? (
              <ChoicePills
                name={`${fieldId}-type`}
                legend={REPORT_COPY.typeLabel}
                options={reportableFacilityTypeSchema.options.map((value) => ({
                  value,
                  label: getFacilityTypeLabel(value),
                }))}
                value={facilityType}
                onChange={setFacilityType}
                displayLang={displayLang}
              />
            ) : (
              <div className="space-y-2">
                <label
                  htmlFor={`${fieldId}-note`}
                  className="block text-sm font-semibold text-[#0F1E3D]"
                >
                  {pickText(REPORT_COPY.noteLabel, displayLang)}
                </label>
                <textarea
                  id={`${fieldId}-note`}
                  rows={3}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={error ? errorId : `${fieldId}-privacy`}
                  className={FIELD_CLASS}
                />
                <p id={`${fieldId}-privacy`} className="text-xs text-slate-600">
                  {pickText(REPORT_COPY.privacy, displayLang)}
                </p>
              </div>
            )}

            {error ? (
              <p
                id={errorId}
                role="alert"
                className="rounded-xl bg-[#F43F5E]/10 px-3 py-2 text-sm font-medium text-[#BE123C]"
              >
                {pickText(error, displayLang)}
              </p>
            ) : null}

            <Button
              type="submit"
              disabled={mutation.isPending}
              className="w-full rounded-full sm:w-auto"
            >
              {mutation.isPending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              {pickText(
                mutation.isPending ? REPORT_COPY.sending : REPORT_COPY.send,
                displayLang,
              )}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
