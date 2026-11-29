import template from './scalecommerce-vo-tag-picker.html.twig';
import './scalecommerce-vo-tag-picker.scss';
import { addTag } from '../../helper/video-tags';

/**
 * One multi-tag field for the chosen tags (core `sw-multi-tag-select`) with one-click suggestions of the
 * organization's existing tags; new tags only with `allow-create` (issues #37, #77). `v-model` is the list of tag names.
 */
Shopware.Component.register('scalecommerce-vo-tag-picker', {
    template,

    props: {
        modelValue: { type: Array, required: true },
        // [{ name, video_count }] from GET tags
        available: { type: Array, required: false, default: () => [] },
        allowCreate: { type: Boolean, required: false, default: false },
        disabled: { type: Boolean, required: false, default: false },
        label: { type: String, required: false, default: '' },
    },

    emits: ['update:modelValue'],

    computed: {
        // Existing tags that are not chosen yet, offered as one-click suggestions.
        suggestions() {
            const chosen = new Set(
                this.modelValue.map((tag) => tag.toLowerCase())
            );
            return this.available
                .filter((tag) => !chosen.has(tag.name.toLowerCase()))
                .slice(0, 12);
        },
    },

    methods: {
        // What the field accepts on Enter: a valid name; without allow-create only an existing tag.
        validate(term) {
            const next = addTag(this.modelValue, term);
            if (next === this.modelValue) {
                return false;
            }
            if (this.allowCreate) {
                return true;
            }
            const name = String(term).trim().toLowerCase();
            return this.available.some(
                (tag) => tag.name.toLowerCase() === name
            );
        },

        // The core field hands over the whole list; going through addTag keeps names trimmed and unique.
        onUpdate(values) {
            this.$emit(
                'update:modelValue',
                values.reduce((tags, value) => addTag(tags, value), [])
            );
        },

        onPick(name) {
            if (name) {
                this.$emit('update:modelValue', addTag(this.modelValue, name));
            }
        },
    },
});
