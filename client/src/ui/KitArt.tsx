import { useEffect, useState } from 'react';
import { kitReady, kitSvg, loadKit, svgUri, type KitName } from '../art/kit';

// FR-31: a drawing from the direction-B art kit as an <img>, recoloured to a player's colour
// where the kit uses its placeholder (the Guest's jumper, coat, shoes).

function useKitReady(): boolean {
    const [ready, setReady] = useState(kitReady);
    useEffect(() => {
        if (ready) return;
        let live = true;
        loadKit().then(() => { if (live) setReady(true); }, () => { /* art missing: show nothing */ });
        return () => { live = false; };
    }, [ready]);
    return ready;
}

interface Props {
    name: KitName;
    /** Player colour for coat, shoes and the Guest's jumper; never for the Auntie. */
    colour?: string;
    className?: string;
    /** Spoken name; decorative drawings leave it out. */
    alt?: string;
}

export function KitArt({ name, colour, className, alt }: Props) {
    const ready = useKitReady();
    if (!ready) return <span className={className} aria-hidden />;
    return <img className={className} src={svgUri(kitSvg(name, colour))} alt={alt ?? ''} aria-hidden={alt ? undefined : true} draggable={false} />;
}
