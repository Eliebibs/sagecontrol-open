import * as React from "react";
import { View, Text, Platform, Pressable } from "react-native";
import { useRouter } from 'expo-router';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Ionicons } from '@expo/vector-icons';
import { MarkdownView } from "./markdown/MarkdownView";
import { t } from '@/text';
import { Message, UserTextMessage, AgentTextMessage, ToolCallMessage } from "@/sync/typesMessage";
import { Metadata } from "@/sync/storageTypes";
import { ToolView } from "./tools/ToolView";
import { AgentEvent } from "@/sync/typesRaw";
import { sync } from '@/sync/sync';
import { useSetting } from '@/sync/storage';
import { Option } from './markdown/MarkdownView';
import { layout } from "./layout";
import { parseLocalCommandMessage, isUserSlashCommandEcho } from './parseLocalCommandMessage';
import { resolveUserMessageBubbleColor } from '@/utils/userMessageBubbleColor';
import { retryPromptOnAgentWithAlert } from '@/panes/retryOnAgent';
import { agentLabel } from '@/panes/switchAgent';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { explainFailure } from '@/sync/explainFailure';
import { OrbitButton } from '@/orbit';
import { Modal } from '@/modal';

export const MessageView = React.memo((props: {
  message: Message;
  metadata: Metadata | null;
  sessionId: string;
  getMessageById?: (id: string) => Message | null;
}) => {
  return (
    <View
      style={styles.messageContainer}
      renderToHardwareTextureAndroid={Platform.OS !== 'web'}
    >
      <View style={styles.messageContent}>
        <RenderBlock
          message={props.message}
          metadata={props.metadata}
          sessionId={props.sessionId}
          getMessageById={props.getMessageById}
        />
      </View>
    </View>
  );
});

// RenderBlock function that dispatches to the correct component based on message kind
function RenderBlock(props: {
  message: Message;
  metadata: Metadata | null;
  sessionId: string;
  getMessageById?: (id: string) => Message | null;
}): React.ReactElement {
  switch (props.message.kind) {
    case 'user-text':
      return (
        <UserTextBlock
          message={props.message}
          metadata={props.metadata}
          sessionId={props.sessionId}
        />
      );

    case 'agent-text':
      return <AgentTextBlock message={props.message} sessionId={props.sessionId} />;

    case 'tool-call':
      return <ToolCallBlock
        message={props.message}
        metadata={props.metadata}
        sessionId={props.sessionId}
        getMessageById={props.getMessageById}
      />;

    case 'agent-event':
      return <AgentEventBlock event={props.message.event} metadata={props.metadata} sessionId={props.sessionId} />;

    default:
      // Exhaustive check - TypeScript will error if we miss a case
      const _exhaustive: never = props.message;
      throw new Error(`Unknown message kind: ${_exhaustive}`);
  }
}

function UserTextBlock(props: {
  message: UserTextMessage;
  metadata: Metadata | null;
  sessionId: string;
}) {
  const handleOptionPress = React.useCallback((option: Option) => {
    sync.sendMessage(props.sessionId, option.title, { source: 'option' });
  }, [props.sessionId]);

  const userMessageBubbleColor = useSetting('userMessageBubbleColor');
  const { theme } = useUnistyles();
  const bubblePalette = resolveUserMessageBubbleColor(userMessageBubbleColor, theme.dark);
  const bubbleStyle = {
    backgroundColor: bubblePalette.background,
    borderColor: bubblePalette.border,
  };
  // Claude Agent SDK emits synthetic user messages wrapped in tags like
  // <local-command-caveat>…</local-command-caveat> and
  // <command-message>…</command-message><command-name>/foo</command-name>
  // whenever a slash command runs. The plain MarkdownView renders these as
  // literal text, which looks broken. Collapse them into chips or hide
  // them entirely depending on what kind of wrapper this is.
  // The user's own slash-command input is shown optimistically (carries a
  // localId); the SDK then injects the canonical wrapper chip. Hide the raw
  // echo so we don't render the command twice. Gated to Claude flavor only:
  // Codex/Gemini don't reliably emit the <command-*> wrapper, so hiding the
  // echo there would drop the command with nothing to replace it. (Absent
  // flavor == Claude, matching the convention used elsewhere.)
  const isClaudeFlavor = !props.metadata?.flavor || props.metadata.flavor === 'claude';
  if (isClaudeFlavor && isUserSlashCommandEcho(props.message.text, props.message.localId != null)) {
    return null;
  }

  const parsed = parseLocalCommandMessage(props.message.displayText || props.message.text);
  if (parsed.kind === 'caveat') {
    return null;
  }
  if (parsed.kind === 'goal-confirmation') {
    return null;
  }
  if (parsed.kind === 'goal-run') {
    return (
      <View style={styles.userMessageContainer}>
        <View style={[styles.userMessageBubble, styles.userMessageBubbleSolid, bubbleStyle, styles.goalMessageBubble]}>
          <MarkdownView markdown={parsed.goal} onOptionPress={handleOptionPress} sessionId={props.sessionId} />
        </View>
        <View style={styles.goalSentRow}>
          <Ionicons name="locate-outline" size={16} color={styles.goalSentText.color} />
          <Text style={styles.goalSentText}>{t('message.sentAsGoal')}</Text>
        </View>
      </View>
    );
  }
  if (parsed.kind === 'command-run') {
    return (
      <View style={styles.userMessageContainer}>
        {parsed.args ? (
          <View style={[styles.userMessageBubble, styles.userMessageBubbleSolid, bubbleStyle, styles.commandMessageBubble]}>
            <MarkdownView markdown={parsed.args} onOptionPress={handleOptionPress} sessionId={props.sessionId} />
          </View>
        ) : null}
        <View style={[styles.commandChip, styles.userMessageBubbleSolid, bubbleStyle]}>
          <Text style={styles.commandChipText}>/{parsed.commandName}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.userMessageContainer}>
      {/* Text owns long-press so native selection / Markdown Copy v2 can work
          without also opening the rewind picker. Rewind remains in session actions. */}
      <View style={[styles.userMessageBubble, styles.userMessageBubbleSolid, bubbleStyle]}>
        <MarkdownView markdown={parsed.text} onOptionPress={handleOptionPress} sessionId={props.sessionId} />
      </View>
    </View>
  );
}

function AgentTextBlock(props: {
  message: AgentTextMessage;
  sessionId: string;
}) {
  const { theme } = useUnistyles();
  const handleOptionPress = React.useCallback((option: Option) => {
    return sync.sendMessage(props.sessionId, option.title, { source: 'option' });
  }, [props.sessionId]);

  // Hide thinking messages
  if (props.message.isThinking) {
    return null;
  }

  return (
    <View style={styles.agentMessageContainer}>
      <MarkdownView markdown={props.message.text} onOptionPress={handleOptionPress} sessionId={props.sessionId} createdAt={props.message.createdAt} />
    </View>
  );
}

function TurnFailedBlock(props: {
  event: Extract<AgentEvent, { type: 'turn-failed' }>;
  sessionId: string;
}) {
  const [retrying, setRetrying] = React.useState(false);
  const router = useRouter();
  const { theme } = useUnistyles();
  const { prompt, agent } = { prompt: props.event.retryPrompt, agent: props.event.retryAgent };
  const canRetry = Boolean(prompt && agent);

  const handleRetry = React.useCallback(async () => {
    if (!prompt || !agent || retrying) {
      return;
    }
    setRetrying(true);
    try {
      const newSessionId = await retryPromptOnAgentWithAlert(props.sessionId, agent, prompt);
      if (newSessionId) {
        navigateToWorkspaceSession(router, newSessionId);
      }
    } finally {
      setRetrying(false);
    }
  }, [prompt, agent, retrying, props.sessionId, router]);

  const explanation = React.useMemo(() => explainFailure({
    raw: props.event.message,
    resetAtMs: props.event.resetAt !== undefined ? props.event.resetAt * 1000 : null,
  }), [props.event.message, props.event.resetAt]);
  const openAgentLB = explanation.action?.kind === 'openAgentLB';
  const showButton = openAgentLB || (canRetry && explanation.action !== undefined);
  const handleAction = React.useCallback(() => {
    if (openAgentLB) {
      const { AgentLBDialog } = require('@/agent-lb/AgentLBDialog') as typeof import('@/agent-lb/AgentLBDialog');
      Modal.show({ component: AgentLBDialog } as never);
      return;
    }
    void handleRetry();
  }, [openAgentLB, handleRetry]);

  return (
    <View style={styles.turnFailedContainer}>
      <View style={styles.turnFailedHeader}>
        <Ionicons name="alert-circle-outline" size={16} color={theme.colors.textDestructive} />
        <Text style={styles.turnFailedTitle}>{explanation.title}</Text>
      </View>
      <Text style={styles.turnFailedMessage}>{explanation.body}</Text>
      {showButton && (
        <View style={{ alignSelf: 'flex-start' }}>
          <OrbitButton
            variant="quiet"
            size="sm"
            disabled={retrying}
            onPress={handleAction}
            label={openAgentLB
              ? explanation.action!.label
              : retrying
                ? t('message.turnFailedRetryStarting')
                : t('message.turnFailedRetryOn', { agent: agentLabel(agent!) })}
          />
        </View>
      )}
    </View>
  );
}

function AgentEventBlock(props: {
  event: AgentEvent;
  metadata: Metadata | null;
  sessionId: string;
}) {
  const eventText = styles.agentEventText;
  if (props.event.type === 'switch') {
    return (
      <View style={styles.agentEventContainer}>
        <Text style={eventText}>{t('message.switchedToMode', { mode: props.event.mode })}</Text>
      </View>
    );
  }
  if (props.event.type === 'message') {
    return (
      <View style={styles.agentEventContainer}>
        <Text style={eventText}>{props.event.message}</Text>
      </View>
    );
  }
  if (props.event.type === 'turn-failed') {
    return <TurnFailedBlock event={props.event} sessionId={props.sessionId} />;
  }
  if (props.event.type === 'limit-reached') {
    const explanation = explainFailure({ raw: 'usage limit reached', resetAtMs: props.event.endsAt * 1000 });
    return (
      <View style={styles.agentEventContainer}>
        <Text style={eventText}>{explanation.title}. {explanation.body}</Text>
      </View>
    );
  }
  return (
    <View style={styles.agentEventContainer}>
      <Text style={eventText}>{t('message.unknownEvent')}</Text>
    </View>
  );
}

function ToolCallBlock(props: {
  message: ToolCallMessage;
  metadata: Metadata | null;
  sessionId: string;
  getMessageById?: (id: string) => Message | null;
}) {
  if (!props.message.tool) {
    return null;
  }
  return (
    <View style={styles.toolContainer}>
      <ToolView
        tool={props.message.tool}
        metadata={props.metadata}
        messages={props.message.children}
        sessionId={props.sessionId}
        messageId={props.message.id}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  messageContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  messageContent: {
    flexDirection: 'column',
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    maxWidth: layout.maxWidth,
    overflow: 'hidden',
  },
  userMessageContainer: {
    maxWidth: '100%',
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    paddingHorizontal: theme.spacing.lg,
  },
  userMessageBubble: {
    backgroundColor: theme.colors.userMessageBackground,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.radius.lg,
    marginBottom: theme.spacing.md,
    maxWidth: '86%',
  },
  userMessageBubbleSolid: {
    borderWidth: Platform.select({ web: 0, default: StyleSheet.hairlineWidth }),
    overflow: 'hidden',
  },
  goalMessageBubble: {
    marginBottom: 6,
  },
  commandMessageBubble: {
    marginBottom: 6,
  },
  goalSentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    maxWidth: '100%',
    opacity: 0.72,
  },
  goalSentText: {
    color: theme.colors.agentEventText,
    fontSize: theme.typography.size.small,
    lineHeight: theme.typography.lineHeight.small,
    fontFamily: theme.typography.family.sans,
  },
  commandChip: {
    backgroundColor: theme.colors.userMessageBackground,
    borderColor: theme.colors.divider,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: theme.radius.lg,
    marginBottom: theme.spacing.md,
    maxWidth: '100%',
    opacity: 0.65,
  },
  commandChipText: {
    color: theme.colors.input.text,
    fontSize: theme.typography.size.small,
    fontFamily: theme.typography.family.mono,
  },
  agentMessageContainer: {
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.lg,
    maxWidth: '100%',
  },
  agentEventContainer: {
    marginHorizontal: theme.spacing.sm,
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  agentEventText: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.size.footnote,
    lineHeight: theme.typography.lineHeight.footnote,
    letterSpacing: theme.typography.tracking.footnote,
    fontFamily: theme.typography.family.sans,
    textAlign: 'center',
  },
  turnFailedContainer: {
    marginHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.textDestructive,
    gap: theme.spacing.xs,
  },
  turnFailedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  turnFailedTitle: {
    color: theme.colors.textDestructive,
    fontSize: theme.typography.size.footnote,
    fontFamily: theme.typography.family.sans,
  },
  turnFailedMessage: {
    color: theme.colors.text,
    fontSize: theme.typography.size.footnote,
    lineHeight: theme.typography.lineHeight.footnote,
    fontFamily: theme.typography.family.sans,
  },
  turnFailedReset: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.size.footnote,
    fontFamily: theme.typography.family.sans,
  },
  turnFailedButton: {
    marginTop: theme.spacing.xs,
    alignSelf: 'flex-start',
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surfaceHigh,
  },
  turnFailedButtonPressed: {
    opacity: 0.6,
  },
  turnFailedButtonText: {
    color: theme.colors.text,
    fontSize: theme.typography.size.footnote,
    fontFamily: theme.typography.family.sans,
  },
  toolContainer: {
    marginHorizontal: theme.spacing.sm,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  debugText: {
    color: theme.colors.agentEventText,
    fontSize: theme.typography.size.footnote,
  },
}));
