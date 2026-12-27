import {Polyline, Rect, init} from '../zrender';
import Animation from '../../../../src/animation/Animation';

describe('ElementAnimation', function () {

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

    it('Should interpolate array keyframes when the initial radius is a number', function () {
        const rect = new Rect({shape: {r: 4}});
        const animator = rect.animate('shape')
            .when(0, {r: [2, 4]})
            .when(100, {r: [6, 8]})
            .start();

        const clip = animator.getClip();
        clip.onframe(0.5);
        const radius = rect.shape.r;
        expect(radius).toEqual([4, 6]);

        clip.onframe(1);
        expect(rect.shape.r).toBe(radius);
        expect(rect.shape.r).toEqual([6, 8]);
    });

    it('Should write interpolated values to a replacement target with a zero radius', function () {
        const rect = new Rect({shape: {r: [2, 4]}});
        const animator = rect.animate('shape')
            .when(100, {r: [6, 8]})
            .start();

        const next = new Rect({shape: {r: 0}});
        animator.changeTarget(next.shape);
        animator.getClip().onframe(0.5);

        expect(next.shape.r).toEqual([4, 6]);
        expect(rect.shape.r).toEqual([2, 4]);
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