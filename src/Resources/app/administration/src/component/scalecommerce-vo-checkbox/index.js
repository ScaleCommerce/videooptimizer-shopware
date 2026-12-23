import template from './scalecommerce-vo-checkbox.html.twig';

const { Component } = Shopware;

/**
 * mt-checkbox for both administrations: Shopware 6.6 knows `checked` only, 6.7 has `modelValue` (#126).
 */
Component.register('scalecommerce-vo-checkbox', {
    template,

    props: {
        modelValue: { type: Boolean, required: false, default: false },
    },

    emits: ['update:modelValue'],

    methods: {
        // The one event both versions send, once per click; the event of the native input may arrive too.
        onChange(value) {
            if (typeof value === 'boolean') {
                this.$emit('update:modelValue', value);
            }
        },
    },
});
