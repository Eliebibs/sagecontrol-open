import { MarkdownSpan, parseMarkdown } from './parseMarkdown';
import * as React from 'react';
import { Image, Pressable, View, Platform } from 'react-native';
import { HorizontalScrollView } from '../HorizontalScrollView';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { markdownStyles as style } from './markdownStyles';
import { Text } from '../StyledText';
import { SimpleSyntaxHighlighter } from '../SimpleSyntaxHighlighter';
import { Modal } from '@/modal';
import { storage, useLocalSetting } from '@/sync/storage';
import { useShallow } from 'zustand/react/shallow';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';
import { optionAnswer } from './optionChoice';
import { storeTempText } from '@/sync/persistence';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { MermaidRenderer } from './MermaidRenderer';
import { SageUiView } from './SageUiView';
import { t } from '@/text';
import { isHttpMarkdownLink } from './linkUtils';
import { openExternalUrl } from '@/utils/openExternalUrl';
import { isAbsoluteFilePath } from '@/utils/filePathDetection';
import { openLocalFile } from '@/utils/openLocalFile';
import { installPlainTextCopy, useCopied } from '@/utils/copyText';

//
//
let metaHeld = false;
let filePathAffordanceInstalled = false;
function ensureFilePathAffordance() {
    if (filePathAffordanceInstalled) return;
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    filePathAffordanceInstalled = true;
    const styleEl = document.createElement('style');
    styleEl.textContent =
        '[data-sage-file-path]{cursor:text !important}'
        + 'body.sage-meta-held [data-sage-file-path]{cursor:pointer !important;text-decoration:underline}';
    document.head.appendChild(styleEl);
    const sync = (e: KeyboardEvent) => {
        metaHeld = e.metaKey || e.ctrlKey;
        document.body.classList.toggle('sage-meta-held', metaHeld);
    };
    window.addEventListener('keydown', sync, true);
    window.addEventListener('keyup', sync, true);
    window.addEventListener('blur', () => {
        metaHeld = false;
        document.body.classList.remove('sage-meta-held');
    });
}
ensureFilePathAffordance();
installPlainTextCopy();

async function handleFilePathOpen(path: string) {
    const result = await openLocalFile(path);
    if (result.outcome === 'copied') {
        Modal.alert('Path copied', "Can't open files from the browser — the path was copied to your clipboard.", [{ text: t('common.ok'), style: 'cancel' }]);
    } else if (result.outcome === 'error') {
        Modal.alert('Couldn’t open file', `${path}\n\nThe file may not exist on this machine (the session can be remote). The path was copied to your clipboard.`, [{ text: t('common.ok'), style: 'cancel' }]);
    }
}

// Option type for callback
export type Option = {
    title: string;
};

export const MarkdownView = React.memo((props: { 
    markdown: string;
    onOptionPress?: (option: Option) => void | Promise<unknown>;
    sessionId?: string;
    createdAt?: number;
}) => {
    const blocks = React.useMemo(() => parseMarkdown(props.markdown), [props.markdown]);
    
    // Backwards compatibility: The original version just returned the view, wrapping the list of blocks.
    // It made each of the individual text elements selectable. When we enable the markdownCopyV2 feature,
    // we disable the selectable property on individual text segments on mobile only. Instead, the long press
    // will be handled by a wrapper Pressable. If we don't disable the selectable property, then you will see
    // the native copy modal come up at the same time as the long press handler is fired.
    const markdownCopyV2 = useLocalSetting('markdownCopyV2');
    const selectable = Platform.OS === 'web' || !markdownCopyV2;
    const router = useRouter();

    const handleLinkPress = React.useCallback((url: string) => {
        if (!isHttpMarkdownLink(url)) {
            return;
        }

        void openExternalUrl(url);
    }, []);

    const handleLongPress = React.useCallback(() => {
        try {
            const textId = storeTempText(props.markdown);
            router.push(`/text-selection?textId=${textId}`);
        } catch (error) {
            console.error('Error storing text for selection:', error);
            Modal.alert('Error', 'Failed to open text selection. Please try again.');
        }
    }, [props.markdown, router]);
    const renderContent = () => {
        return (
            <View style={{ width: '100%' }}>
                {blocks.map((block, index) => {
                    if (block.type === 'text') {
                        return <RenderTextBlock spans={block.content} key={index} first={index === 0} last={index === blocks.length - 1} selectable={selectable} onLinkPress={handleLinkPress} />;
                    } else if (block.type === 'header') {
                        return <RenderHeaderBlock level={block.level} spans={block.content} key={index} first={index === 0} last={index === blocks.length - 1} selectable={selectable} onLinkPress={handleLinkPress} />;
                    } else if (block.type === 'horizontal-rule') {
                        return <View style={style.horizontalRule} key={index} />;
                    } else if (block.type === 'list') {
                        return <RenderListBlock items={block.items} key={index} first={index === 0} last={index === blocks.length - 1} selectable={selectable} onLinkPress={handleLinkPress} />;
                    } else if (block.type === 'numbered-list') {
                        return <RenderNumberedListBlock items={block.items} key={index} first={index === 0} last={index === blocks.length - 1} selectable={selectable} onLinkPress={handleLinkPress} />;
                    } else if (block.type === 'code-block') {
                        return <RenderCodeBlock content={block.content} language={block.language} key={index} first={index === 0} last={index === blocks.length - 1} selectable={selectable} />;
                    } else if (block.type === 'mermaid') {
                        return <MermaidRenderer content={block.content} key={index} />;
                    } else if (block.type === 'sage-ui') {
                        return <SageUiView block={block.block} key={index} />;
                    } else if (block.type === 'options') {
                        return <RenderOptionsBlock items={block.items} key={index} first={index === 0} last={index === blocks.length - 1} selectable={selectable} onOptionPress={props.onOptionPress} sessionId={props.sessionId} createdAt={props.createdAt} />;
                    } else if (block.type === 'table') {
                        return <RenderTableBlock headers={block.headers} rows={block.rows} onLinkPress={handleLinkPress} selectable={selectable} key={index} first={index === 0} last={index === blocks.length - 1} />;
                    } else if (block.type === 'image') {
                        return <RenderImageBlock url={block.url} alt={block.alt} key={index} first={index === 0} last={index === blocks.length - 1} />;
                    } else {
                        return null;
                    }
                })}
            </View>
        );
    }

    if (!markdownCopyV2) {
        return renderContent();
    }
    
    if (Platform.OS === 'web') {
        return renderContent();
    }
    
    // Use GestureDetector with LongPress gesture - it doesn't block pan gestures
    // so horizontal scrolling in code blocks and tables still works
    const longPressGesture = Gesture.LongPress()
        .minDuration(500)
        .onStart(() => {
            handleLongPress();
        })
        .runOnJS(true);

    return (
        <GestureDetector gesture={longPressGesture}>
            <View style={{ width: '100%' }}>
                {renderContent()}
            </View>
        </GestureDetector>
    );
});

type RenderSpanProps = {
    spans: MarkdownSpan[];
    baseStyle?: any;
    selectable: boolean;
    onLinkPress: (url: string) => void;
};

function RenderTextBlock(props: { spans: MarkdownSpan[], first: boolean, last: boolean, selectable: boolean, onLinkPress: (url: string) => void }) {
    return <Text selectable={props.selectable} style={[style.text, props.first && style.first, props.last && style.last]}><RenderSpans spans={props.spans} baseStyle={style.text} selectable={props.selectable} onLinkPress={props.onLinkPress} /></Text>;
}

function RenderHeaderBlock(props: { level: 1 | 2 | 3 | 4 | 5 | 6, spans: MarkdownSpan[], first: boolean, last: boolean, selectable: boolean, onLinkPress: (url: string) => void }) {
    const s = (style as any)[`header${props.level}`];
    const headerStyle = [style.header, s, props.first && style.first, props.last && style.last];
    return <Text selectable={props.selectable} style={headerStyle}><RenderSpans spans={props.spans} baseStyle={headerStyle} selectable={props.selectable} onLinkPress={props.onLinkPress} /></Text>;
}

const BULLETS = ['•', '◦', '▪'] as const;

function RenderListBlock(props: { items: { depth: number, spans: MarkdownSpan[] }[], first: boolean, last: boolean, selectable: boolean, onLinkPress: (url: string) => void }) {
    const listStyle = [style.text, style.list];
    return (
        <View style={{ flexDirection: 'column', marginBottom: 8, gap: 6 }}>
            {props.items.map((item, index) => (
                <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-start', paddingLeft: item.depth * 16 }}>
                    <Text selectable={false} style={[listStyle, { marginRight: 8, marginTop: 1 }]}>{BULLETS[Math.min(item.depth, BULLETS.length - 1)]}</Text>
                    <Text selectable={props.selectable} style={[listStyle, { flex: 1 }]}><RenderSpans spans={item.spans} baseStyle={listStyle} selectable={props.selectable} onLinkPress={props.onLinkPress} /></Text>
                </View>
            ))}
        </View>
    );
}

function RenderNumberedListBlock(props: { items: { number: number, depth: number, spans: MarkdownSpan[] }[], first: boolean, last: boolean, selectable: boolean, onLinkPress: (url: string) => void }) {
    const listStyle = [style.text, style.list];
    return (
        <View style={{ flexDirection: 'column', marginBottom: 8, gap: 6 }}>
            {props.items.map((item, index) => (
                <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-start', paddingLeft: item.depth * 16 }}>
                    <Text selectable={false} style={[listStyle, { marginRight: 8, marginTop: 1 }]}>{item.number}.</Text>
                    <Text selectable={props.selectable} style={[listStyle, { flex: 1 }]}><RenderSpans spans={item.spans} baseStyle={listStyle} selectable={props.selectable} onLinkPress={props.onLinkPress} /></Text>
                </View>
            ))}
        </View>
    );
}

function RenderCodeBlock(props: { content: string, language: string | null, first: boolean, last: boolean, selectable: boolean }) {
    const [isHovered, setIsHovered] = React.useState(false);
    const { copied, copy } = useCopied();
    const showCopy = isHovered || copied || Platform.OS !== 'web';

    return (
        <View
            style={[style.codeBlock, props.first && style.first, props.last && style.last]}
            // @ts-ignore - Web only events
            onMouseEnter={() => setIsHovered(true)}
            // @ts-ignore - Web only events
            onMouseLeave={() => setIsHovered(false)}
        >
            {props.language && <Text selectable={props.selectable} style={style.codeLanguage}>{props.language}</Text>}
            <HorizontalScrollView
                contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 16 }}
            >
                <SimpleSyntaxHighlighter
                    code={props.content}
                    language={props.language}
                    selectable={props.selectable}
                />
            </HorizontalScrollView>
            <View
                style={[style.copyButtonWrapper, showCopy && style.copyButtonWrapperVisible]}
                {...(Platform.OS === 'web' ? ({ className: 'copy-button-wrapper' } as any) : {})}
            >
                <Pressable
                    style={style.copyButton}
                    onPress={() => copy(props.content)}
                    accessibilityRole="button"
                >
                    <Text style={style.copyButtonText}>{copied ? t('common.copied') : t('common.copy')}</Text>
                </Pressable>
            </View>
        </View>
    );
}

function RenderImageBlock(props: { url: string, alt: string, first: boolean, last: boolean }) {
    const accessibleLabel = props.alt || 'Markdown image';

    return (
        <View style={[style.imageBlock, props.first && style.first, props.last && style.last]}>
            <Image
                source={{ uri: props.url }}
                style={style.image}
                accessibilityLabel={accessibleLabel}
                resizeMode="contain"
            />
            {props.alt ? (
                <Text style={style.imageCaption}>{props.alt}</Text>
            ) : null}
        </View>
    );
}

function RenderOptionsBlock(props: {
    items: string[],
    first: boolean,
    last: boolean,
    selectable: boolean,
    onOptionPress?: (option: Option) => void | Promise<unknown>,
    sessionId?: string,
    createdAt?: number,
}) {
    const { theme } = useUnistyles();
    const [pending, setPending] = React.useState<string | null>(null);
    const answer = storage(useShallow((state) => {
        if (!props.sessionId || props.createdAt == null) return { picked: null, answered: false };
        return optionAnswer(state.sessionMessages[props.sessionId]?.messages ?? [], props.createdAt, props.items);
    }));
    const chosen = pending ?? answer.picked;
    const locked = pending !== null || answer.answered;

    const choose = (item: string) => {
        if (locked || !props.onOptionPress) return;
        setPending(item);
        Promise.resolve(props.onOptionPress({ title: item })).catch(() => setPending(null));
    };

    return (
        <View style={[style.optionsContainer, props.first && style.first, props.last && style.last]}>
            {props.items.map((item, index) => {
                const isChosen = item === chosen;
                const label = (
                    <View style={style.optionRow}>
                        <Text selectable={props.selectable} style={[style.optionText, isChosen && style.optionTextChosen]}>{item}</Text>
                        {isChosen ? <Ionicons name="checkmark-circle" size={18} color={theme.colors.accent} /> : null}
                    </View>
                );
                if (!props.onOptionPress) {
                    return <View key={index} style={style.optionItem}>{label}</View>;
                }
                return (
                    <Pressable
                        key={index}
                        disabled={locked}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isChosen, disabled: locked }}
                        style={(state) => [
                            style.optionPressable,
                            style.optionItem,
                            !locked && (state as { hovered?: boolean }).hovered && style.optionItemHovered,
                            state.pressed && style.optionItemPressed,
                            isChosen && style.optionItemChosen,
                            locked && !isChosen && style.optionItemRetired,
                        ]}
                        onPress={() => choose(item)}
                    >
                        {label}
                    </Pressable>
                );
            })}
        </View>
    );
}

function CopyableCode({ text, baseStyle }: { text: string; baseStyle: RenderSpanProps['baseStyle'] }) {
    const { copied, copy } = useCopied();
    return (
        <Text
            onPress={() => copy(text.trim())}
            accessibilityRole="button"
            accessibilityLabel={`${t('common.copy')} ${text.trim()}`}
            style={[baseStyle, style.code, copied && style.codeCopied]}
        >
            {copied ? `${text} ✓` : text}
        </Text>
    );
}

function RenderSpans(props: RenderSpanProps) {
    return (<>
        {props.spans.map((span, index) => {
            if (span.url) {
                const isExternalLink = isHttpMarkdownLink(span.url);
                return (
                    <Text
                        key={index}
                        selectable={props.selectable}
                        accessibilityRole={isExternalLink ? 'link' : undefined}
                        style={[props.baseStyle, isExternalLink && style.link, span.styles.map(s => style[s])]}
                        {...(isExternalLink && Platform.OS === 'web' ? { onClick: () => props.onLinkPress(span.url!) } as any : {})}
                        onPress={isExternalLink && Platform.OS !== 'web'
                            ? () => props.onLinkPress(span.url!)
                            : undefined}
                    >
                        {span.text}
                    </Text>
                );
            } else {
                const isFilePath = Platform.OS === 'web'
                    && span.styles.includes('code')
                    && isAbsoluteFilePath(span.text);
                if (isFilePath) {
                    const path = span.text.trim();
                    return (
                        <Text
                            key={index}
                            selectable={props.selectable}
                            style={[props.baseStyle, span.styles.map(s => style[s])]}
                            accessibilityLabel={`File path ${path} — ⌘-click to open`}
                            onPress={() => {
                                if (metaHeld) void handleFilePathOpen(path);
                            }}
                            {...({
                                dataSet: { sageFilePath: 'true' },
                                title: '⌘-click to open',
                            } as any)}
                        >
                            {span.text}
                        </Text>
                    );
                }
                if (Platform.OS !== 'web' && span.styles.includes('code') && span.text.trim()) {
                    return <CopyableCode key={index} text={span.text} baseStyle={props.baseStyle} />;
                }
                return <Text key={index} selectable={props.selectable} style={[props.baseStyle, span.styles.map(s => style[s])]}>{span.text}</Text>
            }
        })}
    </>)
}

// Plain-text length of a span array — used to estimate column widths.
function spansLength(spans: MarkdownSpan[]): number {
    let n = 0;
    for (const s of spans) n += s.text.length;
    return n;
}

const TABLE_MIN_COL_WIDTH = 80;
const TABLE_MAX_COL_WIDTH = 360;
const TABLE_CHAR_WIDTH = 9.5;
const TABLE_HEADER_CHAR_WIDTH = 10.5;
const TABLE_CELL_H_PADDING = 24;

// Row-first layout with content-estimated column widths.
//
// - Each column's width is picked from the widest text in that column (header +
//   rows), clamped to [MIN, MAX]. This gives column-alignment across rows and
//   lets narrow columns (like "1, 2, 3") stay narrow.
// - Each row is a flex row — default `alignItems: 'stretch'` makes all cells in
//   a row match the tallest cell's height.
// - Wrapped in a horizontal ScrollView so wide tables still scroll instead of
//   being squashed unreadably.
function RenderTableBlock(props: {
    headers: MarkdownSpan[][],
    rows: MarkdownSpan[][][],
    onLinkPress: (url: string) => void,
    selectable: boolean,
    first: boolean,
    last: boolean
}) {
    const columnCount = props.headers.length;
    const rowCount = props.rows.length;
    const isLastCol = (colIndex: number) => colIndex === columnCount - 1;
    const isLastRow = (rowIndex: number) => rowIndex === rowCount - 1;

    const columnWidths = React.useMemo(() => {
        const widths = new Array(columnCount).fill(0);
        for (let c = 0; c < columnCount; c++) {
            widths[c] = spansLength(props.headers[c] ?? []) * TABLE_HEADER_CHAR_WIDTH;
        }
        for (const row of props.rows) {
            for (let c = 0; c < columnCount; c++) {
                widths[c] = Math.max(widths[c], spansLength(row[c] ?? []) * TABLE_CHAR_WIDTH);
            }
        }
        return widths.map(px => Math.min(TABLE_MAX_COL_WIDTH, Math.max(TABLE_MIN_COL_WIDTH, Math.ceil(px) + TABLE_CELL_H_PADDING)));
    }, [props.headers, props.rows, columnCount]);

    const tableWidth = React.useMemo(() => columnWidths.reduce((a, b) => a + b, 0) + Math.max(0, columnCount - 1), [columnWidths, columnCount]);
    const [available, setAvailable] = React.useState<number | null>(null);
    const needsScroll = available !== null && tableWidth > available + 1;

    const body = (
        <View style={{ width: tableWidth }}>
            {/* Header row */}
            <View style={[style.tableRow, style.tableHeaderRow]}>
                {props.headers.map((header, colIndex) => (
                    <View
                        key={`header-${colIndex}`}
                        style={[style.tableCell, style.tableHeaderCell, { width: columnWidths[colIndex] }, !isLastCol(colIndex) && style.tableCellBorderRight]}
                    >
                        <Text style={style.tableHeaderText}>
                            <RenderSpans spans={header} baseStyle={style.tableHeaderText} onLinkPress={props.onLinkPress} selectable={props.selectable} />
                        </Text>
                    </View>
                ))}
            </View>
            {/* Data rows */}
            {props.rows.map((row, rowIndex) => (
                <View
                    key={`row-${rowIndex}`}
                    style={[style.tableRow, !isLastRow(rowIndex) && style.tableRowBorderBottom]}
                >
                    {props.headers.map((_, colIndex) => (
                        <View
                            key={`cell-${rowIndex}-${colIndex}`}
                            style={[style.tableCell, { width: columnWidths[colIndex] }, !isLastCol(colIndex) && style.tableCellBorderRight]}
                        >
                            <Text style={style.tableCellText}>
                                <RenderSpans spans={row[colIndex] ?? []} baseStyle={style.tableCellText} onLinkPress={props.onLinkPress} selectable={props.selectable} />
                            </Text>
                        </View>
                    ))}
                </View>
            ))}
        </View>
    );

    return (
        <View
            style={[style.tableContainer, props.first && style.first, props.last && style.last]}
            onLayout={(e) => {
                const w = Math.round(e.nativeEvent.layout.width);
                setAvailable((prev) => (prev === w ? prev : w));
            }}
        >
            {needsScroll ? (
                <HorizontalScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ width: tableWidth }}>
                    {body}
                </HorizontalScrollView>
            ) : body}
        </View>
    );
}
