declare module 'word-extractor' {
  interface Doc { getBody(): string; getFootnotes(): string; getEndnotes(): string }
  export default class WordExtractor { extract(source: string | Buffer): Promise<Doc> }
}
