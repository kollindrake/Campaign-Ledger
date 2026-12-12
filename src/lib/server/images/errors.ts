/** A conversion failure with a message that can be shown to the person who uploaded the file. */
export class ImageError extends Error {
	constructor(
		readonly code: 'empty' | 'too-large' | 'too-small' | 'unsupported' | 'corrupt' | 'unsafe',
		message: string
	) {
		super(message);
		this.name = 'ImageError';
	}
}
