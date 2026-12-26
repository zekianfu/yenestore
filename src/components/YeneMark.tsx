/**
 * The Yene Store mark: a white tote bag with the Y torn out of its top-right corner, on a black
 * circle (brand/logo). Drawn from the one-path version BotFather accepted, so it is the same
 * shape everywhere and needs no file or font.
 */
export function YeneMark({ size = 30, label }: { size?: number; label?: string }) {
  return (
    <svg
      className="yene-mark"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="50" cy="50" r="50" fill="#111111" />
      <path
        fill="#ffffff"
        fillRule="evenodd"
        transform="scale(0.1953125)"
        d="M230.2 125.4L239.1 125.3L251.4 126.8L264.7 130.9L272.4 134.4L280.1 139.1L285.7 143.3L291.3 148.4L296.5 154.1L301.8 161.3L305.7 167.9L308.9 175.1L311.4 182.3L313.4 191L314.4 200.2L314.6 229.9L317.3 230.4L236 302.7L191.7 258.6L188.4 255.9L185.3 254.5L180.7 253.3L174.6 253.8L169 256.3L166.1 258.6L163.7 261.6L161.6 266.8L161 271.4L162.2 277.5L164.4 281.5L217.3 334.8L217.4 379.9L218.9 386L220.7 389.1L222.7 391.4L227.8 394.9L230.9 395.9L235.5 396.5L239.6 395.9L242.7 394.9L245.2 393.5L248.5 390.7L251.6 386L253.1 379.9L253.3 335.4L357.1 243.2L371.7 230.2L399.1 230.4L373.4 384.5L371.9 389.6L368.7 395.8L364.9 400.4L361 403.7L353.3 407.6L348.7 408.8L343 409.3L148 409.3L142.3 408.8L136.7 407.2L131.6 404.7L126.6 400.9L123.8 397.8L120.7 393.2L118.7 388.6L117.6 384.5L91.9 230.4L155.6 230.1L156 201.2L157.5 188.4L159.1 182.3L161.6 175.1L164.9 167.9L169.8 159.7L174.5 153.6L179.1 148.5L184.3 143.7L191 138.7L197.1 135L205.8 130.9L213 128.4L219.1 126.8ZM230.4 161.3L223.2 162.6L220.2 163.7L214.5 166.2L210.4 168.8L204.8 173.5L201.5 177.2L196.5 184.8L193.4 192.5L191.9 200.7L191.7 229.9L240.1 230.1L278.5 230.1L278.8 204.8L278.2 197.1L275.7 188.4L272 181.2L266.3 174.1L262.1 170.3L256 166.2L247.3 162.6L239.1 161.1Z"
      />
    </svg>
  );
}
