import { Fragment, type ReactNode } from 'react';

/** Fills `{name}` slots in a translated string with React nodes (icons, keycaps). */
export function withNodes(template: string, nodes: Record<string, ReactNode>): ReactNode[] {
    return template.split(/(\{\w+\})/).map((part, i) => {
        const slot = /^\{(\w+)\}$/.exec(part)?.[1];
        return <Fragment key={i}>{slot !== undefined && slot in nodes ? nodes[slot] : part}</Fragment>;
    });
}
