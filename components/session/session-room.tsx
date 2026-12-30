"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { formatCents } from "@/lib/format";
import type {
  ItemClaim,
  Profile,
  SessionItem,
  SessionParticipant,
  SplitSession,
} from "@/lib/types";
import { QrInviteSheet } from "./qr-invite-sheet";
import { ParticipantRail } from "./participant-rail";
import { TaxTipPayerSheet } from "./tax-tip-payer-sheet";
import { PersonalBreakdownSheet } from "./personal-breakdown-sheet";
import { LockedSummaryView } from "./locked-summary-view";
import { SessionRoomHeader } from "./session-room-header";
import { SessionModeControls } from "./session-mode-controls";
import { ItemizedSplitSection } from "./itemized-split-section";
import { EqualSplitSection } from "./equal-split-section";
import { CustomSplitSection } from "./custom-split-section";
import { LiveBottomBar } from "./live-bottom-bar";
import { FinalizeConfirmSheet } from "./finalize-confirm-sheet";
import { useSessionRoom } from "./use-session-room";

export interface SessionRoomProps {
  initialSession: SplitSession;
  initialParticipants: SessionParticipant[];
  initialItems: SessionItem[];
  initialClaims: ItemClaim[];
  initialProfiles: Profile[];
  currentUserId: string;
  isAnonymousUser: boolean;
}

export function SessionRoom({
  initialSession,
  initialParticipants,
  initialItems,
  initialClaims,
  initialProfiles,
  currentUserId,
  isAnonymousUser,
}: SessionRoomProps) {
  const searchParams = useSearchParams();
  const [qrOpen, setQrOpen] = useState(() => searchParams.get("qr") === "1");
  const [chargesOpen, setChargesOpen] = useState(false);
  const [inspectParticipantId, setInspectParticipantId] = useState<
    string | null
  >(null);
  const [finalizeConfirmOpen, setFinalizeConfirmOpen] = useState(false);

  const room = useSessionRoom({
    initialSession,
    initialParticipants,
    initialItems,
    initialClaims,
    initialProfiles,
    currentUserId,
  });

  const inspectedParticipant = inspectParticipantId
    ? (room.participantsById.get(inspectParticipantId) ?? null)
    : null;
  const inspectedBreakdown = inspectParticipantId
    ? (room.computation.breakdowns[inspectParticipantId] ?? null)
    : null;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SessionRoomHeader
        title={room.session.title}
        joinCode={room.session.join_code}
        billTotalCents={room.computation.billTotalCents}
        isLive={room.isLive}
        onOpenCharges={() => setChargesOpen(true)}
        onOpenQr={() => setQrOpen(true)}
      />

      {room.session.status === "locked" ? (
        <LockedSummaryView
          session={room.session}
          participants={room.participants}
          profilesById={room.profilesById}
          computation={room.computation}
          myParticipantId={room.myParticipant?.id ?? null}
          isHost={room.isHost}
          isAnonymousUser={isAnonymousUser}
          onReopen={room.handleReopen}
          reopening={room.reopening}
        />
      ) : (
        <main className="flex-1 pb-32">
          <ParticipantRail
            participants={room.participants}
            breakdowns={room.computation.breakdowns}
            onlineProfileIds={room.onlineProfileIds}
            myParticipantId={room.myParticipant?.id ?? null}
            activeParticipantId={room.resolvedActiveParticipantId}
            isHost={room.isHost}
            isLive={room.isLive}
            onSelectActiveParticipant={room.setActiveParticipantId}
            onAddPlaceholder={room.handleAddPlaceholder}
            onRemovePlaceholder={room.handleRemovePlaceholder}
            onInspectParticipant={setInspectParticipantId}
          />

          <SessionModeControls
            splitMode={room.session.split_mode}
            isHost={room.isHost}
            discrepancyCents={room.computation.discrepancyCents}
            receiptTotalCents={room.session.receipt_total_cents}
            onSwitchMode={room.handleSwitchMode}
          />

          {room.session.split_mode === "itemized" && (
            <ItemizedSplitSection
              items={room.items}
              claimsByItemId={room.claimsByItemId}
              participantsById={room.participantsById}
              activeParticipantId={room.resolvedActiveParticipantId}
              unclaimedItemIds={room.computation.unclaimedItemIds}
              unclaimedCents={room.computation.unclaimedCents}
              isHost={room.isHost}
              isLive={room.isLive}
              onToggleClaim={room.handleToggleClaim}
              onSetShares={room.handleSetShares}
              onAddItem={room.handleAddItem}
              onEditItem={room.handleEditItem}
              onDeleteItem={room.handleDeleteItem}
              onSplitQuantity={room.handleSplitQuantity}
              onSplitUnclaimedEvenly={room.handleSplitUnclaimedEvenly}
            />
          )}

          {room.session.split_mode === "equal" && (
            <EqualSplitSection
              effectiveSubtotalCents={room.computation.effectiveSubtotalCents}
              participants={room.participants}
              breakdowns={room.computation.breakdowns}
              myParticipantId={room.myParticipant?.id ?? null}
              isHost={room.isHost}
              onSaveSubtotal={room.handleSaveSubtotal}
              onToggleEqualIncluded={room.handleToggleEqualIncluded}
            />
          )}

          {room.session.split_mode === "custom" && (
            <CustomSplitSection
              customMode={room.session.custom_mode}
              effectiveSubtotalCents={room.computation.effectiveSubtotalCents}
              customRemainingCents={room.computation.customRemainingCents}
              customRemainingBps={room.computation.customRemainingBps}
              participants={room.participants}
              breakdowns={room.computation.breakdowns}
              myParticipantId={room.myParticipant?.id ?? null}
              isHost={room.isHost}
              onSwitchCustomMode={room.handleSwitchCustomMode}
              onUpdateCustomValue={room.handleUpdateCustomValue}
            />
          )}

          <div className="px-4 pt-4">
            <button
              type="button"
              onClick={() => setChargesOpen(true)}
              className="flex w-full items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 text-left transition hover:bg-surface-subtle/50"
            >
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-foreground">
                  Tax, Tip &amp; Payer
                </div>
                <div className="text-muted tabular-nums">
                  Tax {formatCents(room.computation.taxCents)} · Tip{" "}
                  {formatCents(room.computation.tipCents)}
                  {room.computation.feeCents > 0
                    ? ` · Fee ${formatCents(room.computation.feeCents)}`
                    : ""}
                  {room.computation.discountCents > 0
                    ? ` · Disc -${formatCents(room.computation.discountCents)}`
                    : ""}
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <span>{room.isHost ? "Edit" : "View"}</span>
                <ChevronRight className="h-4 w-4" />
              </div>
            </button>
          </div>
        </main>
      )}

      {room.isLive && (
        <LiveBottomBar
          myParticipant={room.myParticipant}
          myTotalOwedCents={room.myBreakdown?.totalOwedCents ?? 0}
          readyCount={room.readyCount}
          participantCount={room.participants.length}
          isHost={room.isHost}
          finalizing={room.finalizing}
          onInspectMe={() =>
            room.myParticipant && setInspectParticipantId(room.myParticipant.id)
          }
          onToggleReady={room.handleToggleReady}
          onRequestFinalize={() => {
            if (
              room.session.split_mode === "itemized" &&
              room.computation.unclaimedItemIds.length > 0
            ) {
              setFinalizeConfirmOpen(true);
            } else {
              room.handleFinalize(false);
            }
          }}
        />
      )}

      <FinalizeConfirmSheet
        open={finalizeConfirmOpen}
        unclaimedCount={room.computation.unclaimedItemIds.length}
        unclaimedCents={room.computation.unclaimedCents}
        participantCount={room.participants.length}
        finalizing={room.finalizing}
        onConfirmSplitEvenly={() =>
          room.handleFinalize(true, () => setFinalizeConfirmOpen(false))
        }
        onClose={() => setFinalizeConfirmOpen(false)}
      />

      <QrInviteSheet
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        joinCode={room.session.join_code}
        title={room.session.title}
      />
      <TaxTipPayerSheet
        open={chargesOpen}
        onClose={() => setChargesOpen(false)}
        session={room.session}
        participants={room.participants}
        computation={room.computation}
        isHost={room.isHost}
        isLive={room.isLive}
        onUpdateSessionCharges={room.handleUpdateCharges}
        onUpdatePayers={room.handleUpdatePayers}
      />
      <PersonalBreakdownSheet
        participant={inspectedParticipant}
        breakdown={inspectedBreakdown}
        onClose={() => setInspectParticipantId(null)}
      />
    </div>
  );
}
