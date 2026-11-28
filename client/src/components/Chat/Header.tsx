import { memo, useMemo, useState, useEffect, useRef } from 'react';
import { useRecoilValue } from 'recoil';
import { useNavigate, useParams } from 'react-router-dom';
import { Coins } from 'lucide-react';
import { TooltipAnchor } from '@librechat/client';
import { useIsSubmitting } from '@librechat/chat/react';
import useBalanceSummary from '~/hooks/useBalanceSummary';
import {
  getConfigDefaults,
  Constants,
  PermissionTypes,
  Permissions,
  isForcedTemporaryRetention,
} from 'librechat-data-provider';
import { OpenSidebar, PresetsMenu, NewChat, HeaderMenu } from './Menus';
import { TemporaryChat, TemporaryChatIndicator } from './TemporaryChat';
import useDrawerViewport from '~/hooks/Nav/useDrawerViewport';
import ModelSelector from './Menus/Endpoints/ModelSelector';
import { BackgroundTasksButton } from './BackgroundTasks';
import { isCodeConversation } from './PullRequest/code';
import { TraceButton, useTraceControl } from './Trace';
import { useGetStartupConfig } from '~/data-provider';
import ExportAndShareMenu from './ExportAndShareMenu';
import SubagentThreadLink from './SubagentThreadLink';
import { PullRequestChip } from './PullRequest';
import BookmarkMenu from './Menus/BookmarkMenu';
import { useChatContext } from '~/Providers';
import AddMultiConvo from './AddMultiConvo';
import { useHasAccess } from '~/hooks';
import { Session } from './Session';
import { cn } from '~/utils';
import store from '~/store';

const defaultInterface = getConfigDefaults().interface;

function BalanceHeaderPill() {
  const navigate = useNavigate();
  const { enabled, balance } = useBalanceSummary();
  const credits = balance?.tokenCredits;
  const prevRef = useRef<number | null>(null);
  const [deducted, setDeducted] = useState<number | null>(null);

  useEffect(() => {
    if (typeof credits !== 'number') return;
    if (prevRef.current !== null && credits < prevRef.current) {
      const diff = Math.round(prevRef.current - credits);
      if (diff > 0) {
        setDeducted(diff);
        const timer = setTimeout(() => setDeducted(null), 4500);
        prevRef.current = credits;
        return () => clearTimeout(timer);
      }
    }
    prevRef.current = credits;
  }, [credits]);

  if (!enabled || typeof credits !== 'number') return null;

  const isLow = credits < 500;
  return (
    <TooltipAnchor
      description="实时可用积分（点击前往钱包充值与账单明细）"
      render={
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors',
            isLow
              ? 'border-status-warning-border bg-status-warning-subtle text-status-warning'
              : 'border-border-light bg-surface-secondary/70 text-text-primary hover:bg-surface-hover',
          )}
        >
          <Coins className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{credits.toLocaleString()}</span>
          {deducted != null && (
            <span className="text-status-error ms-0.5 text-[11px] font-semibold tabular-nums">
              -{deducted.toLocaleString()}
            </span>
          )}
        </button>
      }
    />
  );
}

/** Keep one DOM order while sharing the sidebar's scaled drawer breakpoint. */
function Header({
  parentConversationId,
  readOnly = false,
}: {
  parentConversationId?: string;
  readOnly?: boolean;
}) {
  const { data: startupConfig } = useGetStartupConfig();
  const navVisible = useRecoilValue(store.sidebarExpanded);
  const isSubmitting = useIsSubmitting(0);
  const isSmallScreen = useDrawerViewport();
  const [hasShownMobileMenu, setHasShownMobileMenu] = useState(false);
  useEffect(() => {
    if (isSmallScreen) setHasShownMobileMenu(true);
  }, [isSmallScreen]);

  /** The mobile row only offers a new chat when there is one to leave. Read
   *  from the route rather than the context conversation, which still holds the
   *  previous chat for a render after a history or link navigation. An unsaved
   *  conversation has no id in the route yet, so absence counts as new too. */
  const { conversationId: routeConversationId } = useParams();
  const isNewChat = routeConversationId == null || routeConversationId === Constants.NEW_CONVO;
  /** The context conversation can still be the previous chat for a render, so it counts only
   *  once it is the routed one. Only a code conversation can have a pull request. */
  const { conversation } = useChatContext();
  const showPullRequest =
    !isNewChat &&
    parentConversationId == null &&
    conversation?.conversationId === routeConversationId &&
    isCodeConversation(conversation);

  const interfaceConfig = useMemo(
    () => startupConfig?.interface ?? defaultInterface,
    [startupConfig],
  );

  const hasAccessToBookmarks = useHasAccess({
    permissionType: PermissionTypes.BOOKMARKS,
    permission: Permissions.USE,
  });

  const hasAccessToMultiConvo = useHasAccess({
    permissionType: PermissionTypes.MULTI_CONVO,
    permission: Permissions.USE,
  });

  const hasAccessToTemporaryChat = useHasAccess({
    permissionType: PermissionTypes.TEMPORARY_CHAT,
    permission: Permissions.USE,
  });
  /** An administrator-enforced mode is not a role grant, so it is overlaid here rather than
   *  written into the role's stored permissions; the control is read-only either way. */
  const showTemporaryChat =
    hasAccessToTemporaryChat === true || isForcedTemporaryRetention(interfaceConfig.retentionMode);

  /** Child threads are view-only records of their parent's run and have no trace of their own. */
  const trace = useTraceControl({
    conversationId: isNewChat ? null : routeConversationId,
    traceViewer: interfaceConfig.traceViewer,
    isSubmitting,
    enabled: parentConversationId == null,
  });

  /** The session rail replaces the popover unless the deployment turned it off. Until the
   *  config answers, neither is drawn, so a deployment without the rail never shows its control. */
  const sessionRail = startupConfig != null && interfaceConfig.sessionRail !== false;

  /** The drawer covers the header on mobile; keep its controls out of the tab order. */
  const hiddenBehindNav = navVisible === true && isSmallScreen && 'hidden';

  return (
    /* The composer review is in a z-10 stacking context. Keep header controls
       above it when a tall review reaches the top of a short viewport. */
    <div className="from-surface-canvas via-surface-canvas/70 text-text-primary md:from-surface-canvas/80 md:via-surface-canvas/50 2xl:from-surface-canvas/0 theme-chrome-quiet:bg-surface-canvas theme-chrome-quiet:bg-none absolute top-0 z-20 flex h-[3.25rem] w-full items-center gap-2 bg-gradient-to-b to-transparent p-2 font-semibold 2xl:via-transparent">
      <div className={cn('flex-shrink-0 items-center', isSmallScreen ? 'flex' : 'hidden')}>
        <OpenSidebar testId="header-open-sidebar-button" />
      </div>

      <div
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2',
          !isSmallScreen && 'ps-3 transition-all duration-200 ease-in-out',
          hiddenBehindNav,
        )}
      >
        {parentConversationId != null && (
          <SubagentThreadLink threadId={parentConversationId} labelClassName="hidden lg:inline" />
        )}
        {!readOnly && <ModelSelector startupConfig={startupConfig} />}
        {!readOnly && interfaceConfig.presets === true && interfaceConfig.modelSelect === true && (
          <PresetsMenu />
        )}
        {hasAccessToBookmarks === true && (
          <div className={cn('items-center empty:hidden', isSmallScreen ? 'hidden' : 'flex')}>
            <BookmarkMenu />
          </div>
        )}
        {hasAccessToMultiConvo === true && (
          <div className={cn('items-center empty:hidden', isSmallScreen ? 'hidden' : 'flex')}>
            <AddMultiConvo />
          </div>
        )}
        {/* Desktop only: its details open to the right, into the room this cluster leaves free.
            Small screens reach the same card from the overflow menu. */}
        {!isSmallScreen && showPullRequest && (
          <PullRequestChip key={`pr-${routeConversationId}`} conversationId={routeConversationId} />
        )}
      </div>

      <div className={cn('flex shrink-0 items-center gap-2', hiddenBehindNav)}>
        {showTemporaryChat && <TemporaryChatIndicator />}
        {!isNewChat && <NewChat className={isSmallScreen ? undefined : 'hidden'} />}
        {sessionRail && parentConversationId == null && (
          <Session
            key={routeConversationId ?? Constants.NEW_CONVO}
            conversationId={routeConversationId ?? Constants.NEW_CONVO}
            agentId={conversation?.agent_id}
            isSubmitting={isSubmitting}
            autoOpen={interfaceConfig.sessionRailAutoOpen !== false}
          />
        )}
        {startupConfig != null && !sessionRail && !isNewChat && parentConversationId == null && (
          <BackgroundTasksButton
            key={routeConversationId}
            conversationId={routeConversationId}
            isSubmitting={isSubmitting}
          />
        )}
        {/* Avoid mounting a second action tree on desktop startup. Once visited, retain it
            so resizing does not discard dialogs opened from the mobile menu. */}
        {(isSmallScreen || hasShownMobileMenu) && (
          <HeaderMenu
            startupConfig={startupConfig}
            trace={trace}
            readOnly={readOnly}
            pullRequestConversationId={showPullRequest ? routeConversationId : undefined}
            className={isSmallScreen ? undefined : 'hidden'}
          />
        )}
        <div className={cn('items-center gap-2', isSmallScreen ? 'hidden' : 'flex')}>
          <BalanceHeaderPill />
          {trace.show && <TraceButton onClick={trace.open} />}
          <ExportAndShareMenu
            isSharedButtonEnabled={startupConfig?.sharedLinksEnabled ?? false}
            readOnly={readOnly}
          />
          {showTemporaryChat && <TemporaryChat />}
        </div>
      </div>
    </div>
  );
}

const MemoizedHeader = memo(Header);
MemoizedHeader.displayName = 'Header';

export default MemoizedHeader;
