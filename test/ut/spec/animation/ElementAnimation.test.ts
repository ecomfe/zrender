import {Polyline, Rect, init} from '../zrender';
import Animation from '../../../../src/animation/Animation';

describe('ElementAnimation', function () {

    it('Should not advance a paused animator while the animation loop sleeps', function () {
        const rect = new Rect();
        const animator = rect.animate().when(100, {x: 100}).start();
        const clip = animator.getClip();

        clip.step(0, 0);
        clip.step(20, 20);
        animator.pause();
        clip.step(40, 20);
        expect(rect.x).toBe(20);

        // The loop restarts at 1040. Only the next 20 ms count towards the animation.
        animator.resume();
        clip.step(1060, 20);
        expect(rect.x).toBe(40);
        expect(clip.step(1120, 60)).toBe(true);
        expect(rect.x).toBe(100);
    });

    it('Should ignore time before the first frame when starting paused', function () {
        const rect = new Rect();
        const animator = rect.animate().when(100, {x: 100}).start();
        const clip = animator.getClip();

        animator.pause();
        clip.step(1000, 1000);
        animator.resume();
        clip.step(1020, 20);
        expect(rect.x).toBe(20);
    });

    it.each([false, true])('Should resume after waking during a global pause, manual update %s', (refresh) => {
        const animation = new Animation();
        jest.useFakeTimers();
        try {
            const rect = new Rect();
            const animator = rect.animate().when(100, {x: 100}).start();
            animation.addAnimator(animator);

            jest.setSystemTime(1000);
            animation.start();
            animation.update(true);
            jest.setSystemTime(1020);
            animation.update(true);
            animator.pause();
            jest.setSystemTime(1040);
            animation.update(true);
            animation.stop();
            animation.pause();

            jest.setSystemTime(2040);
            animation.start();
            if (refresh) {
                animation.update(true);
            }
            animation.resume();
            animator.resume();
            jest.setSystemTime(2060);
            animation.update(true);
            expect(rect.x).toBe(40);
        }
        finally {
            animation.stop();
            jest.useRealTimers();
        }
    });

    it('Undefined value should not be animated.', function () {
        const polyline = new Polyline();
        polyline.animateTo({
            shape: {
                foo: 2
            } as any
        }, {
            setToFinal: true
        });

        expect(polyline.animators.length).toEqual(0);
    });


    it('Equal value should not be animated.', function () {
        const polyline = new Polyline();
        polyline.x = 100;
        polyline.animateTo({
            x: 100
        }, {
            setToFinal: true
        });

        expect(polyline.animators.length).toEqual(0);
    });


    it('Should be final state when setToFinal', function () {
        const polyline = new Polyline();
        polyline.animateTo({
            shape: {
                points: [[10, 10], [20, 20], [20, 10]]
            },
            style: {
                fill: 'red'
            },
            x: 10,
            y: 10
        }, {
            setToFinal: true
        });

        expect(polyline.shape.points).toEqual([[10, 10], [20, 20], [20, 10]]);
        expect(polyline.style.fill).toBe('red');
        expect(polyline.x).toBe(10);
        expect(polyline.y).toBe(10);
    });


    it('Original reference should not be replaced', function () {
        const points = [[10, 10], [30, 30]];
        const firstPoint = points[0];
        const polyline = new Polyline({
            shape: { points }
        });
        polyline.animateTo({
            shape: {
                points: [[10, 20], [20, 20], [20, 10]]
            }
        }, {
            setToFinal: true
        });

        expect(polyline.shape.points).toBe(points);
        expect(firstPoint).toEqual([10, 20]);
        expect(points).toEqual([[10, 20], [20, 20], [20, 10]]);
    });

    it('Should call done after animation finished', function () {
        return new Promise(function (resolve) {
            const rect = new Rect();
            const animation = new Animation();
            animation.start();
            rect.animateTo({
                shape: {
                    x: 10, y: 10
                }
            }, {
                duration: 100,
                done: () => {
                    animation.stop();
                    resolve(undefined);
                }
            });
            for (let i = 0; i < rect.animators.length; i++) {
                animation.addAnimator(rect.animators[i]);
            }
        });
    });

    it('Should call abort after animation aborted', function () {
        return new Promise(function (resolve) {
            const rect = new Rect();
            rect.animateTo({
                shape: {
                    x: 10, y: 10
                }
            }, {
                duration: 200,
                aborted: resolve
            });
            setTimeout(function () {
                rect.animateTo({
                    shape: {
                        x: 10, y: 10
                    }
                });
            }, 100);
        });
    });
});