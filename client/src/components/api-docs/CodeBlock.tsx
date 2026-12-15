import { memo } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';

interface CodeBlockProps {
  code: string | Record<string, unknown>;
  language?: 'json' | 'text';
}

/**
 * Code block component with copy-to-clipboard functionality
 * Displays formatted code with syntax highlighting and copy button
 * Memoized to prevent unnecessary re-renders
 *
 * @param code - Code to display (string or object)
 * @param language - Language for syntax highlighting (json or text)
 */
export const CodeBlock = memo<CodeBlockProps>(
  ({ code, language = 'json' }) => {
    const { copied, copy } = useCopyToClipboard();

    const formattedCode =
      typeof code === 'string' ? code : JSON.stringify(code, null, 2);

    const handleCopy = () => {
      copy(formattedCode);
    };

    return (
      <div className="relative group">
        <pre className="bg-muted p-3 rounded text-xs overflow-x-auto font-mono">
          <code className={`language-${language}`}>{formattedCode}</code>
        </pre>

        {/* Copy button - only visible on hover */}
        <Button
          size="sm"
          variant="ghost"
          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 p-0"
          onClick={handleCopy}
          aria-label={copied ? 'Copied to clipboard' : 'Copy to clipboard'}
          title={copied ? 'Copied!' : 'Copy code'}
        >
          {copied ? (
            <Check className="h-4 w-4 text-green-500" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </Button>
      </div>
    );
  },
  (prevProps, nextProps) => {
    // Only re-render if code content changes
    const prevCode =
      typeof prevProps.code === 'string'
        ? prevProps.code
        : JSON.stringify(prevProps.code);
    const nextCode =
      typeof nextProps.code === 'string'
        ? nextProps.code
        : JSON.stringify(nextProps.code);

    return prevCode === nextCode && prevProps.language === nextProps.language;
  }
);

CodeBlock.displayName = 'CodeBlock';
