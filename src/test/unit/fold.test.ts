import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { defaults, patternMatcher } from '../../core/rules';
import { fold, foldPattern } from '../../core/fold';

test('fold strips accents and expands ligatures without collapsing apostrophes', () => {
    assert.equal(fold('été', false), 'ete');
    assert.equal(fold('Été', true), 'Ete');
    assert.equal(fold('cœur', true), 'coeur');
    assert.equal(fold('CŒUR', true), 'COEUR');
    assert.equal(fold('CŒUR', false), 'coeur');
    assert.equal(fold('œuvre', true), 'oeuvre');
    const straight = "aujourd'hui";
    const curly = 'aujourd\u2019hui';
    assert.notEqual(fold(straight, false), fold(curly, false));
});

test('foldPattern keeps regex syntax and expands ligature literals', () => {
    assert.equal(foldPattern('œ+', true), '(?:oe)+');
    assert.equal(foldPattern('\\S+', true), '\\S+');
    assert.equal(foldPattern('été', true), 'ete');
    assert.equal(foldPattern('[éèêë]', true), '[eeee]');
    assert.equal(foldPattern('[œ]', true), '[oe]');
    assert.equal(foldPattern('\\u00e9', true), 'e');
    assert.equal(foldPattern('\\bdans\\b', true), '\\bdans\\b');
});

test('ignore-accents regex follows the case switch and leaves original commands unchanged', () => {
    const sensitive = patternMatcher({ ...defaults, pattern: 'été', regex: true, ignoreAccents: true, caseSensitive: true });
    assert.equal(sensitive('ete'), 'ete');
    assert.equal(sensitive('été'), 'été');
    assert.equal(sensitive('Été'), undefined);
    assert.equal(sensitive('ETE'), undefined);

    const insensitive = patternMatcher({ ...defaults, pattern: 'été', regex: true, ignoreAccents: true, caseSensitive: false });
    assert.equal(insensitive('ETE'), 'ETE');
    assert.equal(insensitive('Été'), 'Été');

    const ligature = patternMatcher({ ...defaults, pattern: 'coeur', regex: true, ignoreAccents: true, caseSensitive: true });
    assert.equal(ligature('cœur'), 'cœur');
    assert.equal(ligature('CŒUR'), undefined);

    const inverse = patternMatcher({ ...defaults, pattern: 'ete', regex: true, ignoreAccents: true, invert: true });
    assert.equal(inverse('été'), undefined);
    assert.equal(inverse('cour'), 'cour');

    const original = patternMatcher({ ...defaults, pattern: 'ete', regex: true });
    assert.equal(original('été'), undefined);
    assert.equal(original('ete'), 'ete');
});
