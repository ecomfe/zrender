describe('touch event detection', () => {
    const navigatorDescriptor = Object.getOwnPropertyDescriptor(global, 'navigator');

    afterEach(() => {
        delete (global as any).window;
        if (navigatorDescriptor) {
            Object.defineProperty(global, 'navigator', navigatorDescriptor);
        }
        else {
            delete (global as any).navigator;
        }
    });

    it.each([
        ['Chrome/158', {}, 1, true],
        ['Chrome/158', {}, 0, false],
        ['Firefox/130', { ontouchstart: null }, 0, true],
        ['Edge/18', {}, 1, false]
    ] as [string, object, number, boolean][])(
        'detects touch support for %s with window %j and maxTouchPoints %i',
        (userAgent, browserWindow, maxTouchPoints, expected) => {
            (global as any).window = browserWindow;
            Object.defineProperty(global, 'navigator', {
                configurable: true,
                value: { userAgent, maxTouchPoints }
            });
            jest.isolateModules(() => {
                const env = require('../../../../src/core/env').default;
                expect(env.touchEventsSupported).toBe(expected);
            });
        }
    );
});
