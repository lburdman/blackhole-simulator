import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { WebGLContext } from '../src/gl/webgl';
import { FullscreenQuad } from '../src/gl/quad';
import { fragSrc, vertSrc } from '../src/shaders/source';
import { SimulationParams } from '../src/sim/params';

// Recording stand-in for WebGL2RenderingContext: no GPU, no canvas.
function fakeGl(opts: { compileOk?: boolean; linkOk?: boolean } = {}) {
    const { compileOk = true, linkOk = true } = opts;
    return {
        VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
        ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, TRIANGLES: 8,
        createShader: vi.fn((type: number) => ({ type })),
        shaderSource: vi.fn(),
        compileShader: vi.fn(),
        getShaderParameter: vi.fn(() => compileOk),
        getShaderInfoLog: vi.fn(() => 'bad shader'),
        deleteShader: vi.fn(),
        createProgram: vi.fn(() => ({ program: true })),
        attachShader: vi.fn(),
        linkProgram: vi.fn(),
        getProgramParameter: vi.fn(() => linkOk),
        getProgramInfoLog: vi.fn(() => 'bad link'),
        deleteProgram: vi.fn(),
        createVertexArray: vi.fn(() => ({ vao: true })),
        bindVertexArray: vi.fn(),
        createBuffer: vi.fn(() => ({ vbo: true })),
        bindBuffer: vi.fn(),
        bufferData: vi.fn(),
        enableVertexAttribArray: vi.fn(),
        vertexAttribPointer: vi.fn(),
        useProgram: vi.fn(),
        drawArrays: vi.fn(),
    };
}

const asGl = (gl: ReturnType<typeof fakeGl>) => gl as unknown as WebGL2RenderingContext;

describe('WebGLContext', () => {
    it('compiles both shaders with the given sources and links them', () => {
        const gl = fakeGl();
        const program = new WebGLContext(asGl(gl)).createProgram(vertSrc, fragSrc);

        expect(program).toEqual({ program: true });
        expect(gl.shaderSource.mock.calls.map((c) => c[1])).toEqual([vertSrc, fragSrc]);
        expect(gl.attachShader).toHaveBeenCalledTimes(2);
        expect(gl.linkProgram).toHaveBeenCalledWith(program);
    });

    it('reports the info log and cleans up when compilation or linking fails', () => {
        const badCompile = fakeGl({ compileOk: false });
        expect(() => new WebGLContext(asGl(badCompile)).createShader(1, 'x')).toThrow('Shader compile error: bad shader');
        expect(badCompile.deleteShader).toHaveBeenCalledTimes(1);

        const badLink = fakeGl({ linkOk: false });
        expect(() => new WebGLContext(asGl(badLink)).createProgram('v', 'f')).toThrow('Program link error: bad link');
        expect(badLink.deleteProgram).toHaveBeenCalledTimes(1);
    });
});

describe('FullscreenQuad', () => {
    it('uploads two triangles covering clip space and draws six vertices', () => {
        const gl = fakeGl();
        const quad = new FullscreenQuad(asGl(gl));

        const positions = gl.bufferData.mock.calls[0][1] as Float32Array;
        expect(positions).toHaveLength(12);
        expect(Math.min(...positions)).toBe(-1);
        expect(Math.max(...positions)).toBe(1);
        expect(gl.vertexAttribPointer).toHaveBeenCalledWith(0, 2, gl.FLOAT, false, 0, 0);

        quad.draw({} as WebGLProgram);
        expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 6);
    });
});

describe('shader sources', () => {
    const declared = new Set([...fragSrc.matchAll(/^\s*uniform\s+\w+\s+(\w+)\s*;/gm)].map((m) => m[1]));

    it('are GLSL ES 3.00 programs with an entry point and balanced braces', () => {
        for (const src of [vertSrc, fragSrc]) {
            expect(src.startsWith('#version 300 es')).toBe(true);
            expect(src).toMatch(/void\s+main\s*\(\s*\)/);
            expect(src.split('{').length).toBe(src.split('}').length);
        }
        expect(vertSrc).toContain('layout(location = 0) in vec2 aPosition');
    });

    it('declare every uniform that main.ts sets, and main.ts sets every declared uniform', () => {
        const mainTs = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
        const set = new Set([...mainTs.matchAll(/uLoc\('(\w+)'\)/g)].map((m) => m[1]));

        expect(set.size).toBeGreaterThan(20);
        expect([...set].filter((name) => !declared.has(name))).toEqual([]);
        expect([...declared].filter((name) => !set.has(name))).toEqual([]);
    });
});

describe('SimulationParams', () => {
    it('has physically consistent defaults', () => {
        const p = new SimulationParams();
        const rs = 2 * p.mass;

        expect(p.diskInner).toBeGreaterThan(rs);
        expect(p.diskOuter).toBeGreaterThan(p.diskInner);
        expect(p.orbiterDist).toBeGreaterThan(rs);
        expect(p.steps).toBeGreaterThanOrEqual(100);
        expect(p.orbiterColor).toHaveLength(3);
        expect(p.paused).toBe(false);
    });
});
