/**
 * Curated theme swatches matching FrameForge design variables.
 */
export const THEME_SWATCHES = [
    { name: 'Primary Blue', color: '#59AFFF' },
    { name: 'Primary Dark', color: '#2377C8' },
    { name: 'Sky Light', color: '#DCEEFF' },
    { name: 'Secondary Ice', color: '#EAF5FF' },
    { name: 'Canvas Mist', color: '#EAF2F9' },
    { name: 'White', color: '#FFFFFF' },
    { name: 'Slate Light', color: '#F5F9FD' },
    { name: 'Border Gray', color: '#DCE6F0' },
    { name: 'Muted Text', color: '#7B8DA3' },
    { name: 'Charcoal Text', color: '#25364A' },
    { name: 'Dark Ink', color: '#182333' },
    { name: 'Night Surface', color: '#1F2937' },
    { name: 'Success Green', color: '#22C55E' },
    { name: 'Warning Amber', color: '#F59E0B' },
    { name: 'Danger Coral', color: '#EF4444' },
    { name: 'Purple Accent', color: '#A855F7' },
    { name: 'Pink Accent', color: '#EC4899' },
    { name: 'Teal Accent', color: '#14B8A6' }
]

/**
 * Normalizes hex or rgb color strings to standard #rrggbb.
 */
export function formatHexColor(value: string): string {
    const trimmed = value.trim()
    if (trimmed.startsWith('#')) {
        if (trimmed.length === 4) {
            return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase()
        }
        return trimmed.slice(0, 7).toUpperCase()
    }
    return trimmed.toUpperCase()
}
