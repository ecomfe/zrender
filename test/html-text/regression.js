// Pixel probes stay inside solid fills, away from antialiasing and font differences.
async function geometryRegression(root, dpr) {
    const zr = zrender.init(root, {devicePixelRatio: dpr, useDirtyRect: true});
    const node = document.createElement('div');
    node.style.background = '#0966aa';
    const label = new zrender.HTMLText({
        x: 120,
        y: 120,
        scaleX: 1.5,
        scaleY: 2,
        rotation: Math.PI / 2,
        style: {width: 60, height: 30, html: node, text: 'fallback'}
    });
    label.setClipPath(new zrender.Rect({shape: {x: 0, y: 0, width: 30, height: 30}}));
    zr.add(label);
    try {
        check(await zr.whenHTMLTextReady(), 'DPR ' + dpr + ' ready');
        const ctx = root.querySelector('canvas').getContext('2d');
        const pixel = (x, y) =>
            Array.from(ctx.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data).join();
        check(pixel(160, 90) === '9,102,170,255', 'DPR ' + dpr + ' rotation + scale');
        check(pixel(160, 50) === '0,0,0,0', 'DPR ' + dpr + ' clip');
        const cover = new zrender.Rect({
            z: 3,
            shape: {x: 150, y: 80, width: 20, height: 20},
            style: {fill: '#ff0000'}
        });
        zr.add(cover);
        zr.flush();
        check(pixel(160, 90) === '255,0,0,255', 'DPR ' + dpr + ' foreground order');
        node.style.background = '#11aa66';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        check(
            pixel(160, 90) === '255,0,0,255' && pixel(140, 90) === '17,170,102,255',
            'DPR ' + dpr + ' repaint respects z order'
        );
        zr.remove(cover);
        label.removeClipPath();
        label.attr('x', 220);
        zr.flush();
        check(
            pixel(160, 90) === '0,0,0,0' && pixel(260, 50) === '17,170,102,255',
            'DPR ' + dpr + ' dirty rectangle + clip removal'
        );
    } finally {
        zr.dispose();
    }
}

async function animationRegression(root) {
    const zr = zrender.init(root);
    const node = document.createElement('span');
    node.textContent = 'animation';
    const el = new zrender.HTMLText({x: 20, y: 20, style: {html: node, width: 80, height: 25}});
    zr.add(el);
    try {
        check(await zr.whenHTMLTextReady(), 'animation ready');
        const original = node.parentElement;
        const positions = [];
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('animation stalled')), 4000);
            el.animate('')
                .when(240, {x: 280})
                .during(() => positions.push(el.x))
                .done(() => {
                    clearTimeout(timer);
                    resolve();
                })
                .start();
        });
        zr.flush();
        check(positions.some(x => x > 20 && x < 280) && el.x === 280, 'animation intermediate frame and endpoint');
        check(
            node.parentElement === original && root.querySelectorAll('[drawable]').length === 1,
            'position animation keeps one wrapper'
        );
        check(
            Math.abs(node.getBoundingClientRect().left - root.getBoundingClientRect().left - 280) < 1,
            'DOM geometry follows endpoint'
        );
    } finally {
        zr.dispose();
    }
}

// The ordinary path must work without any HTML API, including on old browsers.
function dirtyRectRegression(root) {
    const zr = zrender.init(root, {useDirtyRect: true, devicePixelRatio: 1});
    try {
        const rect = new zrender.Rect({shape: {x: 0, y: 0, width: 30, height: 30}, style: {fill: 'red'}});
        zr.add(rect);
        zr.flush();
        const ctx = root.querySelector('canvas').getContext('2d');
        for (const x of [100, 200]) {
            rect.attr('x', x);
            zr.flush();
            const alphas = [8, 108, 208].map(i => ctx.getImageData(i, 8, 1, 1).data[3]);
            check(alphas.join() === (x === 100 ? '0,255,0' : '0,0,255'), 'plain rect move to ' + x);
        }
    } finally {
        zr.dispose();
    }
}

// Use solid fills for raster checks. A translated layer deliberately keeps
// its bitmap in the original location, so inspect the composited export.
async function optimizedRegression(root, dpr, cache) {
    const zr = zrender.init(root, {devicePixelRatio: dpr, htmlText: {cache, willReadFrequently: true}});
    const name = cache + ' DPR ' + dpr + ' ';
    const labels = [];
    const bg = new zrender.Rect({shape: {x: 2, y: 2, width: 12, height: 12}, style: {fill: '#222'}});
    zr.add(bg);
    for (let i = 0; i < 10; i++) {
        const node = document.createElement('button');
        node.style.cssText = 'padding:0;border:none;background:#f00';
        const label = new zrender.HTMLText({
            z: 1, x: 20 + i * 40, y: 30,
            style: {width: 20, height: 20, opacity: 0.5, html: node, text: 'fallback'}
        });
        labels.push(label);
        zr.add(label);
    }
    const first = labels[0];
    const hit = (x, y) => {
        const rect = root.getBoundingClientRect();
        return document.elementFromPoint(rect.x + x, rect.y + y);
    };
    const pixel = (x, y) => zr.painter.getRenderedCanvas({pixelRatio: dpr}).getContext('2d')
        .getImageData(x * dpr, y * dpr, 1, 1).data;
    try {
        check(await zr.whenHTMLTextReady(), name + 'ready');
        const canvas = first.style.html.closest('canvas');
        const ctx = canvas.getContext('2d');
        const base = root.querySelector('canvas');
        check(base !== canvas && root.querySelectorAll('canvas').length === 2, name + 'isolated layer');
        if (ctx.getContextAttributes) {
            check(!base.getContext('2d').getContextAttributes().willReadFrequently
                && ctx.getContextAttributes().willReadFrequently, name + 'hint scoped to labels');
        }
        let draws = 0;
        let images = 0;
        const native = ctx.drawElementImage;
        const blit = ctx.drawImage;
        ctx.drawElementImage = function (...args) {
            draws++;
            return native.apply(this, args);
        };
        ctx.drawImage = function (...args) {
            images++;
            return blit.apply(this, args);
        };
        const red = pixel(26, 35);
        check(red[0] === 255 && Math.abs(red[3] - 128) <= 1 && hit(26, 35) === first.style.html,
            name + 'half opacity and DOM geometry');
        bg.attr('x', 10);
        zr.flush();
        check(!draws && !images, name + 'unrelated shape skips label layer');
        labels.forEach(el => el.attr('y', 70));
        zr.flush();
        check(!draws && !images && hit(26, 75) === first.style.html && hit(26, 35) !== first.style.html,
            name + 'group motion retains DOM hits without redraw');
        const rootRect = root.getBoundingClientRect();
        let point;
        zr.on('mousemove', e => { point = [e.offsetX, e.offsetY]; });
        first.style.html.dispatchEvent(new MouseEvent('mousemove', {
            bubbles: true, clientX: rootRect.left + 26, clientY: rootRect.top + 75
        }));
        check(point && Math.abs(point[0] - 26) < 1 && Math.abs(point[1] - 75) < 1, name + 'event coordinates');
        check(pixel(26, 75)[3] > 120 && !pixel(26, 35)[3], name + 'export includes translation');
        first.attr('y', 110);
        zr.flush();
        check(hit(26, 115) === first.style.html && !pixel(26, 75)[3] && pixel(26, 115)[3] > 120,
            name + 'independent motion resets layer transform');
        if (cache === 'bitmap' && canvas.updateElementGeometry) {
            check(images > 0 && !draws, name + 'warm atlas blits');
        }
        draws = images = 0;
        first.attr('y', 140);
        zr.flush();
        check(draws + images === 1 && pixel(26, 145)[3] > 120 && !pixel(26, 115)[3],
            name + 'sparse draw only paints the moving label');
        first.style.html.style.background = '#00f';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        check(pixel(26, 145)[2] === 255, name + 'DOM repaint invalidates cached content');
        first.attr('x', -100);
        zr.flush();
        check(!first.style.html.isConnected && !pixel(26, 145)[3], name + 'detach offscreen');
        first.attr('x', 20);
        check(await zr.whenHTMLTextReady() && hit(26, 145) === first.style.html, name + 'return to viewport');
        const cover = new zrender.Rect({z: 3, shape: {x: 20, y: 140, width: 20, height: 20}, style: {fill: '#0f0'}});
        zr.add(cover);
        check(await zr.whenHTMLTextReady() && pixel(26, 145)[1] === 255, name + 'foreground wins');
        const last = labels[9];
        last.attr('z', 4);
        check(await zr.whenHTMLTextReady() && last.style.html.closest('canvas') !== first.style.html.closest('canvas')
            && hit(386, 75) === last.style.html && hit(66, 75) === labels[1].style.html,
            name + 'transparent overlay passes clicks to lower labels during emphasis');
        last.attr('z', 1);
        zr.remove(cover);
        check(await zr.whenHTMLTextReady() && pixel(26, 145)[2] === 255, name + 'split restored');
        const nextDpr = dpr === 2 ? 1 : 2;
        const activeCanvas = first.style.html.closest('canvas');
        const activeCtx = activeCanvas.getContext('2d');
        const drawImage = activeCtx.drawImage;
        let tileWidth;
        activeCtx.drawImage = function (...args) {
            if (args.length === 9) {
                tileWidth = args[3];
            }
            return drawImage.apply(this, args);
        };
        zr.resize({devicePixelRatio: nextDpr});
        check(await zr.whenHTMLTextReady() && activeCanvas.width === zr.getWidth() * nextDpr
            && hit(26, 145) === first.style.html && pixel(26, 145)[2] === 255, name + 'resize DPR and hit test');
        if (cache === 'bitmap' && activeCanvas.updateElementGeometry) {
            check(tileWidth === 20 * nextDpr, name + 'rebuild atlas at the new DPR');
        }
        activeCtx.drawImage = drawImage;
        zr.resize({width: 180, height: 160});
        check(await zr.whenHTMLTextReady() && !labels[9].style.html.isConnected
            && pixel(26, 145)[2] === 255, name + 'resize culls outside the new viewport');
        zr.clear();
        zr.flush();
        check(!root.querySelector('[drawable]'), name + 'release all nodes');
    } finally {
        zr.dispose();
    }
}

async function visualOnlyRegression(root) {
    const zr = zrender.init(root, {
        devicePixelRatio: 2, htmlText: {cache: 'bitmap', willReadFrequently: true, interactive: false}
    });
    try {
        const nodes = [0, 1].map(() => {
            const el = document.createElement('button');
            el.style.cssText = 'background:#0966aa;border:0';
            return el;
        });
        const labels = nodes.map((html, i) => new zrender.HTMLText({
            x: 30 + i * 80, y: 40, style: {html, width: 50, height: 30, opacity: 0.5}
        }));
        labels.forEach(label => zr.add(label));
        check(await zr.whenHTMLTextReady(), 'visual-only ready');
        const canvas = nodes[0].closest('canvas');
        const ctx = canvas.getContext('2d');
        let geometryCalls = 0;
        canvas.updateElementGeometry = () => geometryCalls++;
        labels[0].attr('x', 210);
        zr.flush();
        const box = root.getBoundingClientRect();
        nodes[0].focus();
        check(document.activeElement !== nodes[0] && nodes[0].closest('[inert]')
            && !nodes.includes(document.elementFromPoint(box.left + 220, box.top + 50))
            && !nodes.includes(document.elementFromPoint(box.left + 40, box.top + 50)),
            'visual-only labels cannot receive focus or pointer events');
        const rgba = ctx.getImageData(440, 100, 1, 1).data;
        check(!geometryCalls && Math.abs(rgba[3] - 128) <= 1 && rgba[2] > 165
            && !ctx.getImageData(80, 100, 1, 1).data[3], 'visual-only tiles move without stale pixels');
    } finally {
        zr.dispose();
    }
}

async function inputRegression(root) {
    const zr = zrender.init(root, {devicePixelRatio: 1});
    const node = document.createElement('button');
    node.textContent = 'Action';
    node.style.cssText = 'width:100px;height:40px;background:red;border:0;padding:0';
    const text = new zrender.Text({x: 40, y: 40, style: {html: node, width: 100, height: 40}});
    const cover = new zrender.Rect({z: 1, shape: {x: 40, y: 40, width: 50, height: 40}, style: {fill: 'blue'}});
    let domClicks = 0;
    let shapeClicks = 0;
    node.onclick = () => domClicks++;
    cover.on('click', () => shapeClicks++);
    const click = x => {
        const bounds = root.getBoundingClientRect();
        for (const type of ['mousedown', 'mouseup', 'click']) {
            node.dispatchEvent(new MouseEvent(type, {
                bubbles: true, cancelable: true, detail: 1, clientX: bounds.left + x, clientY: bounds.top + 60
            }));
        }
    };
    try {
        zr.add(text);
        zr.add(cover);
        check(await zr.whenHTMLTextReady(), 'occluded HTML input ready');
        click(60);
        check(domClicks === 0 && shapeClicks === 1, 'covered HTML input reaches only the foreground shape');
        click(110);
        check(domClicks === 1 && shapeClicks === 1, 'uncovered part of the same DOM control remains interactive');
        node.click();
        check(domClicks === 2, 'coordinate-free native activation is preserved');
        zr.remove(cover);
        zr.flush();
        click(60);
        check(domClicks === 3 && shapeClicks === 1, 'removing the foreground restores native input');
        zr.clear();

        const live = document.createElement('div');
        live.style.cssText = 'width:40px;height:30px;background:red';
        const leaf = new zrender.HTMLText({x: 40, y: 40, style: {html: live, width: 40, height: 30}});
        zr.add(leaf);
        check(await zr.whenHTMLTextReady(), 'direct HTMLText ready');
        leaf.ensureState('emphasis').hoverLayer = true;
        leaf.useState('emphasis');
        zr.flush();
        live.style.background = 'blue';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const ready = await zr.whenHTMLTextReady();
        const pixel = live.closest('canvas').getContext('2d').getImageData(50, 50, 1, 1).data;
        check(ready && pixel[2] === 255 && pixel[0] === 0, 'direct HTMLText stays live in a requested hover layer');
    }
    finally {
        zr.dispose();
    }
}

async function liveRegression(root) {
    const zr = zrender.init(root, {devicePixelRatio: 1});
    const node = document.createElement('button');
    node.textContent = 'SearchableStation918';
    node.style.cssText = 'border:0;background:#f00;width:160px;height:40px';
    const label = new zrender.HTMLText({x: 10, y: 20, style: {html:node, text:'Station'}});
    zr.add(label);
    try {
        check(await zr.whenHTMLTextReady() && zr.painter.hasInteractiveHTMLText(), 'live DOM ready');
        if (window.find) {
            check(window.find(node.textContent, false, false, true)
                && getSelection().toString() === node.textContent, 'find and select live text');
            getSelection().removeAllRanges();
        }
        node.focus();
        const previous = node.parentNode;
        label.attr('zlevel', 3);
        check(await zr.whenHTMLTextReady(), 'paint on new layer');
        if (Element.prototype.moveBefore) {
            check(document.activeElement === node && previous === node.parentNode, 'focus follows zlevel');
        }
        const ctx = node.closest('canvas').getContext('2d');
        const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const transition = node.animate([{backgroundColor:'#f00'}, {backgroundColor:'#00f'}],
            {duration:1000, fill:'both'});
        transition.pause();
        transition.currentTime = 500;
        await frame();
        const mid = ctx.getImageData(13, 23, 1, 1).data;
        check(mid[0] > 90 && mid[2] > 90, 'CSS animation midpoint');
        transition.finish();
        await frame();
        check(ctx.getImageData(13, 23, 1, 1).data[2] === 255, 'CSS animation final frame');
    } finally {
        zr.dispose();
    }
    check(!node.isConnected && !root.querySelector('[drawable]'), 'live node disposal');
}

async function resizeRegression(root) {
    const zr = zrender.init(root, {devicePixelRatio: 1, useDirtyRect: true});
    const node = document.createElement('div');
    node.style.cssText = 'width:53px;height:24px;background:#0966aa';
    const text = new zrender.Text({style: {html: node, text: 'fallback', x: 10, y: 10}});
    zr.add(text);
    try {
        const ready = zr.whenHTMLTextReady();
        check(zr.painter.hasPendingHTMLText(), 'initial paint pending');
        check(await ready && !zr.painter.hasPendingHTMLText(), 'initial paint settled');
        const box = node.parentElement;
        const ctx = node.closest('canvas').getContext('2d');
        const leaf = text.childrenRef()[0];
        check(text.getBoundingRect().width === 53, 'initial intrinsic size');
        for (const width of [175, 36]) {
            node.style.width = width + 'px';
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            check(node.parentElement === box && box.offsetWidth === width, 'same drawable at ' + width);
            check(text.getBoundingRect().width === width && leaf.getBoundingRect().width === width,
                'parent and leaf bounds at ' + width);
            check(ctx.getImageData(145, 20, 1, 1).data[3] === (width > 140 ? 255 : 0),
                'dirty pixels after resize to ' + width);
        }
        text.setStyle('width', 80);
        check(await zr.whenHTMLTextReady() && box.offsetWidth === 80, 'fixed width');
        node.style.width = '180px';
        node.style.height = '42px';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        check(text.getBoundingRect().width === 80 && text.getBoundingRect().height === 42,
            'mixed fixed and intrinsic axes');
        zr.remove(text);
        zr.flush();
        check(!node.isConnected && !zr.painter.hasPendingHTMLText(), 'resize cleanup');
    }
    finally {
        zr.dispose();
    }
}

async function incrementalRegression(root) {
    const zr = zrender.init(root, {devicePixelRatio: 1});
    function make(x, color, Type = zrender.HTMLText) {
        const node = document.createElement('div');
        node.style.cssText = 'width:40px;height:24px;background:' + color;
        return new Type({x, y: 20, style: {html: node, width: 40, height: 24, text: 'Text', fill: '#222'}});
    }
    const first = make(10, 'red');
    const second = make(70, 'blue', zrender.Text);
    const batch = new zrender.IncrementalDisplayable();
    const block = new zrender.Rect({shape: {x: 145, y: 20, width: 35, height: 24}, style: {fill: '#0f0'}});
    try {
        batch.addDisplayables([block, first]);
        zr.add(batch);
        check(await zr.whenHTMLTextReady(), 'incremental first chunk');
        const ctx = root.querySelector('canvas').getContext('2d');
        const pixel = x => ctx.getImageData(x, 26, 1, 1).data.join();
        if (!zrender.supportsHTMLText()) {
            check(!first.style.html.isConnected && ctx.getImageData(10, 10, 42, 36).data.some(v => v),
                'incremental fallback text');
            return;
        }
        const wrapper = first.style.html.parentElement;
        batch.addDisplayable(second);
        check(await zr.whenHTMLTextReady() && first.style.html.parentElement === wrapper
            && pixel(16) === '255,0,0,255' && pixel(76) === '0,0,255,255'
            && pixel(150) === '0,255,0,255', 'incremental append preserves earlier pixels and nodes');
        first.style.html.style.background = '#ff0';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        check(pixel(16) === '255,255,0,255' && pixel(76) === '0,0,255,255',
            'incremental live DOM replays retained prefix');
        second.hide();
        zr.flush();
        check(!second.style.html.isConnected && pixel(76) === '0,0,0,0', 'incremental hide tail');
        second.show();
        first.attr('x', 210);
        check(await zr.whenHTMLTextReady() && pixel(16) === '0,0,0,0'
            && pixel(216) === '255,255,0,255' && pixel(76) === '0,0,255,255', 'incremental show and move');
        const temporary = make(280, 'red');
        batch.addDisplayable(temporary, true);
        zr.flush();
        check(!temporary.style.html.isConnected && !zr.painter.hasPendingHTMLText(), 'temporary text has no DOM');
        batch.clearDisplaybles();
        zr.flush();
        check(!root.querySelector('[drawable]') && !ctx.getImageData(0, 0, 400, 90).data.some(v => v),
            'incremental clear removes DOM and pixels');
        zr.remove(batch);
        // Guarantee one element per time slice without a wall-clock busy loop.
        let time = Date.now();
        zrender.setPlatformAPI({getTime: () => (time += 20)});
        const head = make(10, 'red');
        const tail = make(70, 'blue', zrender.Text);
        head.incremental = tail.incremental = batch.incremental;
        zr.add(head);
        zr.add(tail);
        batch.addDisplayable(make(145, 'lime'));
        zr.add(batch);
        check(await zr.whenHTMLTextReady() && pixel(16) === '255,0,0,255' && pixel(76) === '0,0,255,255'
            && pixel(150) === '0,255,0,255', 'incremental readiness includes later slices');
        head.style.html.style.background = '#ff0';
        head.setStyle('htmlRevision', 1);
        check(await zr.whenHTMLTextReady() && pixel(16) === '255,255,0,255'
            && pixel(150) === '0,255,0,255', 'incremental replay includes later slices');
        zr.clear();
        check(!root.querySelector('[drawable]'), 'incremental teardown');
    }
    finally {
        zrender.setPlatformAPI({getTime: Date.now});
        zr.dispose();
    }
}
