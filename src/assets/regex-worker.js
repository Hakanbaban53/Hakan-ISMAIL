import { regexMatches, regexMatchesJson, regexTransform, regexTestLines } from './lib/tools.mjs';

self.onmessage = ({data}) => {
    const {pattern, flags, text, operation, replacement} = data;
    try {
        let result;
        const ranges=[];
        if (operation === 'match-json') result = regexMatchesJson(pattern, flags, text);
        else if (operation === 'test-lines') result = regexTestLines(pattern, flags, text);
        else if (!operation || operation === 'match') result = regexMatches(pattern, flags, text, ranges);
        else result = regexTransform(pattern, flags, text, operation, replacement);
        self.postMessage({result,ranges});
    } catch (error) {
        self.postMessage({error: error.message});
    }
};
