import { useEffect, useRef, useState } from 'preact/hooks';
/** Controls reappear on remote/pointer input; Back and media keys keep their normal meaning. */
export function usePlayerControls(fullscreen: boolean, paused: boolean) {
    const [visible, setVisible] = useState(true);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    const reveal = () => {
        setVisible(true);
        clearTimeout(timer.current);
        if (fullscreen && !paused)
            timer.current = setTimeout(() => setVisible(false), 4000);
    };
    useEffect(() => {
        reveal();
        return () => clearTimeout(timer.current);
    }, [fullscreen, paused]);
    useEffect(() => {
        if (!fullscreen) return;
        const key = (event: KeyboardEvent) => {
            if (
                event.key === 'Enter' &&
                document.querySelector('.player-controls.dormant')
            ) {
                event.preventDefault();
                event.stopPropagation();
            }
            reveal();
        };
        const move = (event: MouseEvent) => {
            if (!event.movementX && !event.movementY) return;
            reveal();
        };
        document.addEventListener('keydown', key, true);
        document.addEventListener('mousemove', move);
        return () => {
            document.removeEventListener('keydown', key, true);
            document.removeEventListener('mousemove', move);
        };
    }, [fullscreen, paused]);
    return { visible, reveal };
}
