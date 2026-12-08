import type { INodeProperties } from 'n8n-workflow';

const showMessage = (operation: string) => ({ resource: ['message'], operation: [operation] });

const replyToField: INodeProperties = {
	displayName: 'Reply To',
	name: 'replyTo',
	type: 'string',
	default: '',
	placeholder: 'wamid.HBg...',
	description: 'The wamid of a message to quote. The message is delivered as a quoted reply.',
};

/**
 * What n8n accepts in the Number mode of From, before any request: the
 * numbers normalizePhone accepts, so 8 to 15 digits with an optional leading
 * plus and the usual separators (spaces, dots, dashes, parentheses). The
 * trigger's `account.display_phone_number`, such as "+55 51 8205-3893", passes
 * as it is. n8n wraps the pattern in ^ and $ and skips it for an expression.
 */
export const FROM_NUMBER_PATTERN = '\\s*\\+?(?:[\\s().-]*[0-9]){8,15}[\\s().-]*';

const idempotencyKeyField: INodeProperties = {
	displayName: 'Idempotency Key',
	name: 'idempotencyKey',
	type: 'string',
	default: '',
	description:
		'A value you choose that identifies this send, up to 255 characters. Repeating the same request with the same key within 10 minutes returns the first answer instead of sending a second message. Use it when "Retry On Fail" is on, for example an expression built from the incoming message ID',
};

export const zapClawProperties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Message', value: 'message' },
			{ name: 'Number', value: 'number' },
			{ name: 'Template', value: 'template' },
		],
		default: 'message',
	},

	// Operations
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['message'] } },
		// The 24 hour window lives in these descriptions, which n8n shows under each
		// operation in the list: n8n's review asked to keep it out of notices, which are
		// for short warnings. n8n 3.4.3 clamps them to two lines (about 60 characters
		// each at its default width) with no tooltip, so each one stays short enough to
		// be read whole. The opt-in rule is in To, the template list in Template Name.
		options: [
			{
				name: 'Send Media',
				value: 'sendMedia',
				description:
					'Image, video, document, audio or sticker by link, only to a contact who wrote to you in the last 24 hours',
				action: 'Send a media message',
			},
			{
				name: 'Send Template',
				value: 'sendTemplate',
				description:
					'An approved template with its variables. It can start a conversation outside the 24 hour window.',
				action: 'Send a template message',
			},
			{
				name: 'Send Text',
				value: 'sendText',
				description:
					'Free form text, only to a contact who wrote to you in the last 24 hours. Otherwise, send a template.',
				action: 'Send a text message',
			},
		],
		default: 'sendText',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['number'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the WhatsApp numbers connected to this API key',
				action: 'Get many numbers',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['template'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the approved templates you can send',
				action: 'Get many templates',
			},
		],
		default: 'getAll',
	},

	// Send: from and to. From is a resource locator, not a list only: a list
	// field marks any value it does not hold as "not supported", and the number
	// a trigger gives ("+55 51 8205-3893") is written differently from the
	// list's value ("555182053893"), although both send from the same number.
	// A value saved by 1.0.x is a plain string, which n8n still reads as it is.
	// The typed mode is not named "id": n8n labels a mode of that name "By ID"
	// whatever its displayName. A field dropped on From switches it from the
	// list to this mode, the first one that is not the list.
	{
		displayName: 'From',
		name: 'from',
		type: 'resourceLocator',
		required: true,
		default: { mode: 'list', value: '' },
		displayOptions: { show: { resource: ['message'] } },
		description: 'The connected number that sends the message',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				placeholder: 'Select a number...',
				typeOptions: { searchListMethod: 'searchNumbers', searchable: true },
			},
			{
				// Not "By Number": n8n's mode selector is 92 px wide and cuts it to "By Numb".
				displayName: 'Number',
				name: 'number',
				type: 'string',
				placeholder: 'e.g. 15551234567',
				hint: "Any format, with the country code. To reply, map the trigger's account.display_phone_number",
				validation: [
					{
						type: 'regex',
						properties: {
							regex: FROM_NUMBER_PATTERN,
							errorMessage: 'Enter the number with the country code, for example 15551234567',
						},
					},
				],
			},
		],
	},
	{
		displayName: 'To',
		name: 'to',
		type: 'string',
		required: true,
		default: '',
		placeholder: '15551234567',
		displayOptions: { show: { resource: ['message'] } },
		description:
			"The recipient, as digits with the country code (a leading plus and spaces are removed for you), or the contact's BSUID, the trigger's user_id, when the person hides their number. Message only people who opted in.",
	},

	// Send text
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 4 },
		required: true,
		default: '',
		displayOptions: { show: showMessage('sendText') },
		description: 'The message text, up to 4096 characters',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: showMessage('sendText') },
		options: [
			{
				displayName: 'Link Preview',
				name: 'previewUrl',
				type: 'boolean',
				default: false,
				description: 'Whether WhatsApp renders a link preview for the first URL found in the text',
			},
			replyToField,
			idempotencyKeyField,
		],
	},

	// Send media
	{
		displayName: 'Media Type',
		name: 'mediaType',
		type: 'options',
		required: true,
		default: 'image',
		displayOptions: { show: showMessage('sendMedia') },
		options: [
			{ name: 'Audio', value: 'audio' },
			{ name: 'Document', value: 'document' },
			{ name: 'Image', value: 'image' },
			{ name: 'Sticker', value: 'sticker', description: 'Must be a WebP image, no caption' },
			{ name: 'Video', value: 'video' },
		],
	},
	{
		displayName: 'Media URL',
		name: 'link',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'https://example.com/photo.jpg',
		displayOptions: { show: showMessage('sendMedia') },
		description:
			'Public https URL of the file. Meta downloads it from there. Size caps per type: image 5 MB, video 16 MB (see the ZapClaw docs for the others)',
	},
	{
		displayName: 'Caption',
		name: 'caption',
		type: 'string',
		default: '',
		displayOptions: {
			show: { ...showMessage('sendMedia'), mediaType: ['image', 'video', 'document'] },
		},
		description: 'Text shown under the media',
	},
	{
		displayName: 'File Name',
		name: 'filename',
		type: 'string',
		default: '',
		placeholder: 'invoice.pdf',
		displayOptions: { show: { ...showMessage('sendMedia'), mediaType: ['document'] } },
		description: 'The file name the contact sees',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: showMessage('sendMedia') },
		options: [replyToField, idempotencyKeyField],
	},

	// Send template
	{
		displayName: 'Template Name',
		name: 'templateName',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'order_update',
		displayOptions: { show: showMessage('sendTemplate') },
		description:
			'The name of an approved template. Template, Get Many lists the approved templates and the variables each one takes.',
	},
	{
		displayName: 'Language',
		name: 'language',
		type: 'string',
		required: true,
		default: 'en_US',
		placeholder: 'en_US',
		displayOptions: { show: showMessage('sendTemplate') },
		description: 'The template language code, for example en_US, es_MX or pt_BR',
	},
	{
		displayName: 'Body Variables',
		name: 'bodyVariables',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add variable',
		default: {},
		displayOptions: { show: showMessage('sendTemplate') },
		description:
			'The values of the body variables. Leave Name empty for {{1}}, {{2}} variables, in order. Fill Name for a template with named variables',
		options: [
			{
				displayName: 'Variable',
				name: 'values',
				values: [
					{
						displayName: 'Name',
						name: 'name',
						type: 'string',
						default: '',
						description: 'The variable name, only for a template with named variables',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						description:
							'The value. No new lines, no tabs and no run of more than four spaces; at most the length List Templates shows.',
					},
				],
			},
		],
	},
	{
		displayName: 'Button Variables',
		name: 'buttonVariables',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add button value',
		default: {},
		displayOptions: { show: showMessage('sendTemplate') },
		description: 'Values for buttons that have a variable, such as a dynamic URL suffix',
		options: [
			{
				displayName: 'Button',
				name: 'values',
				values: [
					{
						displayName: 'Button Index',
						name: 'index',
						type: 'number',
						typeOptions: { minValue: 0, maxValue: 9 },
						default: 0,
						description: 'The position of the button in the template, starting at 0',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						description: 'The value for that button',
					},
				],
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: showMessage('sendTemplate') },
		options: [
			{
				displayName: 'Header Media URL',
				name: 'headerMediaUrl',
				type: 'string',
				default: '',
				placeholder: 'https://example.com/banner.jpg',
				description:
					'The media of an image, video or document header, as a public https URL. Meta fetches it.',
			},
			{
				displayName: 'Header Variable',
				name: 'headerVariable',
				type: 'string',
				default: '',
				description: 'The value of the single text variable of a text header, up to 60 characters',
			},
			replyToField,
			idempotencyKeyField,
		],
	},

	// List templates: filters
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add filter',
		default: {},
		displayOptions: { show: { resource: ['template'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Category',
				name: 'category',
				type: 'options',
				default: 'UTILITY',
				options: [
					{ name: 'Authentication', value: 'AUTHENTICATION' },
					{ name: 'Marketing', value: 'MARKETING' },
					{ name: 'Utility', value: 'UTILITY' },
				],
				description: 'Only templates of this category',
			},
			{
				displayName: 'From Name or ID',
				name: 'from',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getNumbers' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Language',
				name: 'language',
				type: 'string',
				default: '',
				placeholder: 'en_US',
				description: 'Only this language code, for example en_US or es_MX',
			},
			{
				displayName: 'Name Contains',
				name: 'name',
				type: 'string',
				default: '',
				description: 'Only templates whose name contains this text',
			},
		],
	},
];
